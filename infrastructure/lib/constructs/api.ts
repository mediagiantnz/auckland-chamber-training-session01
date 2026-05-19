import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Duration, aws_lambda as lambda } from 'aws-cdk-lib';
import { aws_apigatewayv2 as apigwv2 } from 'aws-cdk-lib';
import { aws_apigatewayv2_integrations as apigwIntegrations } from 'aws-cdk-lib';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Resolves to <repo>/contentforge/backend
const BACKEND_ROOT = path.resolve(__dirname, '..', '..', '..', 'backend');
const HANDLERS_ROOT = path.join(BACKEND_ROOT, 'src', 'handlers');
const BACKEND_LOCK = path.join(BACKEND_ROOT, 'package-lock.json');
const BACKEND_TSCONFIG = path.join(BACKEND_ROOT, 'tsconfig.json');

/**
 * Spec for a single Lambda-backed HTTP route. `entry` is relative to the
 * handlers root (e.g. `auth/otpRequest.ts`).
 */
interface RouteSpec {
  readonly key: string;
  readonly method: apigwv2.HttpMethod;
  readonly path: string;
  readonly entry: string;
  /** Lambda profile preset. Defaults to 'crud'. */
  readonly profile?: 'crud' | 'dispatcher' | 'jobGet' | 'scanDispatcher';
}

/**
 * Profile presets for Lambda timeout + memory.
 *
 * Generation dispatchers are 29s/512MB (API Gateway hard 30s ceiling).
 * The worker is 15min/1024MB.
 */
const PROFILES: Record<NonNullable<RouteSpec['profile']>, { timeout: Duration; memory: number }> = {
  crud: { timeout: Duration.seconds(30), memory: 512 },
  dispatcher: { timeout: Duration.seconds(29), memory: 512 },
  scanDispatcher: { timeout: Duration.seconds(29), memory: 512 },
  jobGet: { timeout: Duration.seconds(10), memory: 512 },
};

const ROUTES: RouteSpec[] = [
  // Auth
  { key: 'authOtpRequest', method: apigwv2.HttpMethod.POST, path: '/auth/otp/request', entry: 'auth/otpRequest.ts', profile: 'crud' },
  { key: 'authOtpVerify', method: apigwv2.HttpMethod.POST, path: '/auth/otp/verify', entry: 'auth/otpVerify.ts', profile: 'crud' },
  { key: 'authMe', method: apigwv2.HttpMethod.GET, path: '/me', entry: 'auth/me.ts', profile: 'crud' },

  // Workspaces
  { key: 'workspacesList', method: apigwv2.HttpMethod.GET, path: '/workspaces', entry: 'workspaces/list.ts', profile: 'crud' },
  { key: 'workspacesCreate', method: apigwv2.HttpMethod.POST, path: '/workspaces', entry: 'workspaces/create.ts', profile: 'crud' },
  { key: 'workspacesGet', method: apigwv2.HttpMethod.GET, path: '/workspaces/{id}', entry: 'workspaces/get.ts', profile: 'crud' },
  { key: 'workspacesPatch', method: apigwv2.HttpMethod.PATCH, path: '/workspaces/{id}', entry: 'workspaces/patch.ts', profile: 'crud' },
  { key: 'workspacesArchive', method: apigwv2.HttpMethod.POST, path: '/workspaces/{id}/archive', entry: 'workspaces/archive.ts', profile: 'crud' },
  { key: 'workspacesUnarchive', method: apigwv2.HttpMethod.POST, path: '/workspaces/{id}/unarchive', entry: 'workspaces/unarchive.ts', profile: 'crud' },
  { key: 'workspacesListPackages', method: apigwv2.HttpMethod.GET, path: '/workspaces/{id}/packages', entry: 'workspaces/listPackages.ts', profile: 'crud' },

  // Scans
  { key: 'scansStart', method: apigwv2.HttpMethod.POST, path: '/workspaces/{id}/scan', entry: 'scans/startScan.ts', profile: 'scanDispatcher' },
  { key: 'scansGet', method: apigwv2.HttpMethod.GET, path: '/scans/{scanId}', entry: 'scans/getScan.ts', profile: 'crud' },
  { key: 'scansTopics', method: apigwv2.HttpMethod.POST, path: '/scans/{scanId}/topics', entry: 'scans/generateTopics.ts', profile: 'dispatcher' },

  // Packages
  { key: 'packagesCreate', method: apigwv2.HttpMethod.POST, path: '/workspaces/{id}/packages', entry: 'packages/create.ts', profile: 'crud' },
  { key: 'packagesGet', method: apigwv2.HttpMethod.GET, path: '/packages/{id}', entry: 'packages/get.ts', profile: 'crud' },
  { key: 'packagesPatch', method: apigwv2.HttpMethod.PATCH, path: '/packages/{id}', entry: 'packages/patch.ts', profile: 'crud' },
  { key: 'packagesBlog', method: apigwv2.HttpMethod.POST, path: '/packages/{id}/blog', entry: 'packages/generateBlog.ts', profile: 'dispatcher' },
  { key: 'packagesSocial', method: apigwv2.HttpMethod.POST, path: '/packages/{id}/social', entry: 'packages/generateSocial.ts', profile: 'dispatcher' },
  { key: 'packagesAssets', method: apigwv2.HttpMethod.POST, path: '/packages/{id}/assets', entry: 'packages/generateAssets.ts', profile: 'dispatcher' },
  { key: 'packagesComplete', method: apigwv2.HttpMethod.POST, path: '/packages/{id}/complete', entry: 'packages/complete.ts', profile: 'crud' },

  // Post variants
  { key: 'postsPatch', method: apigwv2.HttpMethod.PATCH, path: '/posts/{id}', entry: 'posts/patch.ts', profile: 'crud' },
  { key: 'postsRegenerate', method: apigwv2.HttpMethod.POST, path: '/posts/{id}/regenerate', entry: 'posts/regenerate.ts', profile: 'dispatcher' },

  // Assets
  { key: 'assetsPatch', method: apigwv2.HttpMethod.PATCH, path: '/assets/{id}', entry: 'assets/patch.ts', profile: 'crud' },

  // Jobs
  { key: 'jobsGet', method: apigwv2.HttpMethod.GET, path: '/jobs/{jobId}', entry: 'jobs/get.ts', profile: 'jobGet' },

  // Stats (dummy data)
  { key: 'statsGet', method: apigwv2.HttpMethod.GET, path: '/stats', entry: 'stats/get.ts', profile: 'crud' },
];

export interface ApiConstructProps {
  readonly commonEnv: Record<string, string>;
}

/**
 * HTTP API Gateway + one NodejsFunction per route + one async worker Lambda.
 *
 * Routes have no API Gateway authoriser: handlers call `requireSession`
 * internally. CORS is fully open for v1.
 */
export class ApiConstruct extends Construct {
  public readonly httpApi: apigwv2.HttpApi;
  public readonly worker: NodejsFunction;
  public readonly routeFunctions: Map<string, NodejsFunction>;
  /** Subset of route functions classified as dispatchers (need worker invoke). */
  public readonly dispatcherFunctions: NodejsFunction[];

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);

    this.routeFunctions = new Map();
    this.dispatcherFunctions = [];

    const commonNodejsProps = {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      projectRoot: BACKEND_ROOT,
      depsLockFilePath: BACKEND_LOCK,
      bundling: {
        format: OutputFormat.ESM,
        mainFields: ['module', 'main'],
        target: 'node22',
        externalModules: ['@aws-sdk/*'],
        sourceMap: true,
        minify: false,
        tsconfig: BACKEND_TSCONFIG,
        // CJS deps (e.g. iconv-lite via cheerio) call require() at module
        // load. ESM bundles need a createRequire shim for that to work.
        banner: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);",
      },
      environment: {
        ...props.commonEnv,
        NODE_OPTIONS: '--enable-source-maps',
      },
    } satisfies Partial<ConstructorParameters<typeof NodejsFunction>[2]>;

    const workerFunctionName = 'contentforge-worker';

    // Shared env, including the literal worker function name (avoids any
    // CFN-level Ref cycle from cross-function or self-references).
    const sharedEnv = {
      ...props.commonEnv,
      WORKER_FN_NAME: workerFunctionName,
      NODE_OPTIONS: '--enable-source-maps',
    };

    // Worker Lambda (no HTTP route). All dispatchers async-invoke this.
    this.worker = new NodejsFunction(this, 'WorkerFn', {
      ...commonNodejsProps,
      entry: path.join(HANDLERS_ROOT, 'worker', 'handler.ts'),
      handler: 'handler',
      functionName: workerFunctionName,
      timeout: Duration.minutes(15),
      memorySize: 1024,
      description: 'Async worker for ContentForge generation + scan jobs.',
      environment: sharedEnv,
    });

    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'contentforge-api',
      description: 'ContentForge HTTP API (v1).',
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [apigwv2.CorsHttpMethod.ANY],
        allowHeaders: ['*'],
        maxAge: Duration.days(1),
      },
      createDefaultStage: true,
    });

    for (const route of ROUTES) {
      const profile = PROFILES[route.profile ?? 'crud'];
      const fn = new NodejsFunction(this, `Fn-${route.key}`, {
        ...commonNodejsProps,
        entry: path.join(HANDLERS_ROOT, route.entry),
        handler: 'handler',
        functionName: `contentforge-${route.key}`,
        timeout: profile.timeout,
        memorySize: profile.memory,
        environment: sharedEnv,
        description: `${route.method} ${route.path}`,
      });

      this.httpApi.addRoutes({
        path: route.path,
        methods: [route.method],
        integration: new apigwIntegrations.HttpLambdaIntegration(
          `Int-${route.key}`,
          fn,
        ),
      });

      this.routeFunctions.set(route.key, fn);
      if (route.profile === 'dispatcher' || route.profile === 'scanDispatcher') {
        this.dispatcherFunctions.push(fn);
      }
    }
  }

  /** All Lambda functions (route Lambdas + worker). */
  public get allFunctions(): NodejsFunction[] {
    return [...this.routeFunctions.values(), this.worker];
  }

  public functionFor(key: string): NodejsFunction {
    const fn = this.routeFunctions.get(key);
    if (!fn) {
      throw new Error(`No Lambda registered for route key '${key}'.`);
    }
    return fn;
  }
}
