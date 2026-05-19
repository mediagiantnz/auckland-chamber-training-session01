import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Duration,
  RemovalPolicy,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_s3 as s3,
  aws_s3_deployment as s3deploy,
} from 'aws-cdk-lib';
import { Construct } from 'constructs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '..', '..', '..', 'frontend', 'dist');

/**
 * Static SPA hosting:
 *   - Private S3 bucket
 *   - CloudFront distribution with OAC
 *   - 403/404 -> /index.html (200) for SPA routing
 *   - BucketDeployment runs only if `frontend/dist` exists at synth time
 */
export class WebConstruct extends Construct {
  public readonly siteBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;
  public readonly deploymentSkipped: boolean;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.siteBucket = new s3.Bucket(this, 'SiteBucket', {
      bucketName: undefined, // let CDK choose, avoids name collisions
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
      versioned: false,
    });

    this.distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      comment: 'ContentForge SPA distribution.',
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      defaultBehavior: {
        // S3BucketOrigin with OAC (replaces the deprecated OAI).
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        compress: true,
      },
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.minutes(5),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.minutes(5),
        },
      ],
    });

    // Conditional deploy: only sync from `frontend/dist` if it actually exists.
    // CfnCondition does not gate asset bundling, so we gate at synth time.
    if (existsSync(FRONTEND_DIST)) {
      new s3deploy.BucketDeployment(this, 'DeploySite', {
        sources: [s3deploy.Source.asset(FRONTEND_DIST)],
        destinationBucket: this.siteBucket,
        distribution: this.distribution,
        distributionPaths: ['/*'],
        prune: true,
        retainOnDelete: false,
      });
      this.deploymentSkipped = false;
    } else {
      // eslint-disable-next-line no-console
      console.warn(
        `[WebConstruct] frontend/dist not found at ${FRONTEND_DIST}. ` +
          'Skipping BucketDeployment. Build the frontend (npm run build) then run cdk deploy again.',
      );
      this.deploymentSkipped = true;
    }
  }
}
