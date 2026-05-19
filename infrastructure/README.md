# ContentForge infrastructure

AWS CDK v2 (TypeScript, ESM) for ContentForge. Single stack: `ContentforgeStack`.
Region: `ap-southeast-2`. All resources tagged `ClientName=AutomateAI`, `Project=ContentForge`.

## Layout

```
infrastructure/
  bin/app.ts                    CDK entry
  lib/contentforge-stack.ts     Composes constructs, wires env vars and IAM
  lib/constructs/
    secrets.ts                  Secrets Manager (JWT, Anthropic key, allowlist)
    data.ts                     DynamoDB single table + GSI1
    auth.ts                     SES domain identity + sendEmail managed policy
    api.ts                      HTTP API + all route Lambdas + worker Lambda
    web.ts                      S3 + CloudFront with OAC, SPA fallback
  cdk.json
  tsconfig.json
  package.json
```

## Prerequisites

- Node 22.x
- AWS CLI configured with credentials for the target account
- CDK bootstrapped in `ap-southeast-2`

## Deploy

```bash
cd infrastructure
npm install

# One-time per account/region:
npx cdk bootstrap aws://<account-id>/ap-southeast-2

# Synth (handy sanity check):
npx cdk synth

# Deploy:
npx cdk deploy
```

The first deploy retains all stateful resources (`RemovalPolicy.RETAIN`).

## Post-deploy manual steps

1. **Seed the Anthropic key**

   ```bash
   aws secretsmanager put-secret-value \
     --region ap-southeast-2 \
     --secret-id contentforge/anthropic-api-key \
     --secret-string 'sk-ant-...'
   ```

2. **Seed the allowed-emails list** (defaulted to `andy@automateai.co.nz`; update as needed)

   ```bash
   aws secretsmanager put-secret-value \
     --region ap-southeast-2 \
     --secret-id contentforge/allowed-emails \
     --secret-string '["andy@automateai.co.nz","other@automateai.co.nz"]'
   ```

3. **Verify the SES domain identity**

   The stack creates `automateai.co.nz` as an SES email identity (`CfnEmailIdentity`).
   Add the DKIM CNAME records SES returns to the domain's DNS. If the domain
   cannot be used, set `createEmailIdentity: false` on `AuthConstruct` in
   `lib/contentforge-stack.ts` and manually verify a single from-address in SES.
   The sandbox needs production access lifted before sending to non-verified
   recipients.

4. **Build and deploy the frontend**

   The `WebConstruct` only runs `BucketDeployment` if `../frontend/dist` exists at
   synth time. Build the frontend first then re-run `cdk deploy`:

   ```bash
   cd ../frontend
   npm install
   npm run build
   cd ../infrastructure
   npx cdk deploy
   ```

## Outputs

After deploy, look for these in the CFN outputs:

- `ApiEndpoint` -> HTTP API base URL
- `CloudFrontDomain` -> SPA URL
- `TableName`, `AssetsBucketName`
- `JwtSecretArn`, `AnthropicSecretArn`, `AllowedEmailsSecretArn`
- `WorkerFunctionName`

## Notes

- Every Lambda runs Node 22 on arm64 with ESM bundling. `@aws-sdk/*` is left
  external (provided by the runtime).
- Dispatcher Lambdas (29s) async-invoke the worker (15min, 1024MB) for all
  long-running jobs (scan, topics, blog, social, assets, regenerate).
- The HTTP API has no API-Gateway-level authoriser; handlers call
  `requireSession` themselves. CORS allows `*` for v1.
- CloudFront uses OAC (not the deprecated OAI) via
  `S3BucketOrigin.withOriginAccessControl`.
