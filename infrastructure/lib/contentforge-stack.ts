import {
  CfnOutput,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_s3 as s3,
} from 'aws-cdk-lib';
import { Construct } from 'constructs';

import { ApiConstruct } from './constructs/api.js';
import { AuthConstruct } from './constructs/auth.js';
import { DataConstruct } from './constructs/data.js';
import { SecretsConstruct } from './constructs/secrets.js';
import { WebConstruct } from './constructs/web.js';

const SENDING_DOMAIN = 'automateai.co.nz';
const FROM_ADDRESS = `noreply@${SENDING_DOMAIN}`;

export class ContentforgeStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // ---------- Constructs ----------

    const data = new DataConstruct(this, 'Data');
    const secrets = new SecretsConstruct(this, 'Secrets');

    // S3 bucket for generated/uploaded assets (logos, future images/videos).
    const assetsBucket = new s3.Bucket(this, 'AssetsBucket', {
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: false,
      removalPolicy: RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
      cors: [
        {
          allowedOrigins: ['*'],
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.HEAD],
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
    });

    const auth = new AuthConstruct(this, 'Auth', {
      sendingDomain: SENDING_DOMAIN,
      fromAddress: FROM_ADDRESS,
      // The automateai.co.nz domain identity already exists in this account,
      // so skip creating a CFN-managed one (would error with AlreadyExists).
      createEmailIdentity: false,
    });

    const commonEnv: Record<string, string> = {
      TABLE_NAME: data.table.tableName,
      JWT_SECRET_ARN: secrets.jwtSecret.secretArn,
      ANTHROPIC_SECRET_ARN: secrets.anthropicApiKey.secretArn,
      ALLOWED_EMAILS_SECRET_ARN: secrets.allowedEmails.secretArn,
      SES_FROM_ADDRESS: FROM_ADDRESS,
      ASSETS_BUCKET: assetsBucket.bucketName,
      ENABLE_REAL_ASSETS: 'false',
      OPUS_MODEL: 'claude-opus-4-7',
      HAIKU_MODEL: 'claude-haiku-4-5-20251001',
      // WORKER_FN_NAME is injected inside ApiConstruct (cyclic-name-safe).
      WORKER_FN_NAME: '',
    };

    const api = new ApiConstruct(this, 'Api', { commonEnv });

    const web = new WebConstruct(this, 'Web');

    // ---------- IAM wiring ----------

    // DDB + secrets: every Lambda needs read/write on the table and read on
    // all three secrets.
    for (const fn of api.allFunctions) {
      data.table.grantReadWriteData(fn);
      secrets.jwtSecret.grantRead(fn);
      secrets.anthropicApiKey.grantRead(fn);
      secrets.allowedEmails.grantRead(fn);
    }

    // Assets bucket: worker + the two package Lambdas that may write asset
    // metadata or upload artefacts get read/write. Everything else stays
    // unauthorised.
    assetsBucket.grantReadWrite(api.worker);
    assetsBucket.grantReadWrite(api.functionFor('packagesCreate'));
    assetsBucket.grantReadWrite(api.functionFor('packagesPatch'));
    // Allow listing the bucket for these too (grantReadWrite covers it).

    // SES sending policy attached only to the OTP request Lambda.
    api.functionFor('authOtpRequest').role?.addManagedPolicy(auth.sesSendPolicy);

    // Dispatchers (scan + generation) need lambda:InvokeFunction on the worker.
    for (const dispatcher of api.dispatcherFunctions) {
      api.worker.grantInvoke(dispatcher);
      // grantInvoke gives both sync and async; that is fine since dispatchers
      // call with InvocationType=Event.
    }

    // The worker may also need to read/write SES (e.g. notify on failure)?
    // Not in scope for v1. Skip.

    // Defensive: make sure the worker can also write to the assets bucket via
    // pre-signed put workflows if it ever generates artefacts.
    // (Already granted above.)

    // ---------- Outputs ----------

    new CfnOutput(this, 'ApiEndpoint', {
      value: api.httpApi.apiEndpoint,
      description: 'ContentForge HTTP API base URL.',
      exportName: 'ContentForge-ApiEndpoint',
    });

    new CfnOutput(this, 'CloudFrontDomain', {
      value: web.distribution.distributionDomainName,
      description: 'CloudFront distribution domain for the SPA.',
      exportName: 'ContentForge-CloudFrontDomain',
    });

    new CfnOutput(this, 'TableName', {
      value: data.table.tableName,
      description: 'DynamoDB table name.',
      exportName: 'ContentForge-TableName',
    });

    new CfnOutput(this, 'AssetsBucketName', {
      value: assetsBucket.bucketName,
      description: 'S3 bucket for ContentForge assets.',
      exportName: 'ContentForge-AssetsBucket',
    });

    new CfnOutput(this, 'JwtSecretArn', {
      value: secrets.jwtSecret.secretArn,
      description: 'Auto-generated JWT signing secret.',
      exportName: 'ContentForge-JwtSecretArn',
    });

    new CfnOutput(this, 'AnthropicSecretArn', {
      value: secrets.anthropicApiKey.secretArn,
      description: 'Placeholder Anthropic API key secret. Seed manually after deploy.',
      exportName: 'ContentForge-AnthropicSecretArn',
    });

    new CfnOutput(this, 'AllowedEmailsSecretArn', {
      value: secrets.allowedEmails.secretArn,
      description: 'JSON array of allowlisted login emails.',
      exportName: 'ContentForge-AllowedEmailsSecretArn',
    });

    new CfnOutput(this, 'WorkerFunctionName', {
      value: api.worker.functionName,
      description: 'Async worker Lambda name (used as WORKER_FN_NAME).',
    });

  }
}
