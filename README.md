# ContentForge

Internal content generation web app for Automate AI Limited (NZ). Generates blog posts and platform-tailored social variants from a destination website. Generate-only in v1: users copy-paste the output into their channels.

## Repository layout

```
contentforge/
├── PRD.md                      Product brief
├── API_CONTRACT.md             Routes, types, DDB keys, env vars
├── infrastructure/             AWS CDK v2 (TypeScript, ESM)
├── backend/                    Lambda handlers + shared lib (TypeScript, ESM, Node 22)
└── frontend/                   React 18 + Vite + Tailwind SPA
```

## Stack

- AWS region: `ap-southeast-2` (Sydney)
- Compute: API Gateway HTTP API + Lambda (Node 22, arm64, ESM)
- Storage: DynamoDB single-table + S3
- Auth: email OTP via SES, HS256 JWT (7-day expiry)
- AI: Anthropic Claude API direct (`claude-opus-4-7` for generation, `claude-haiku-4-5-20251001` for fast tasks)
- Frontend hosting: S3 + CloudFront with Origin Access Control

## Deploy from scratch

### 1. Prerequisites

- Node 22.x
- AWS CLI authenticated to the target account
- `cdk bootstrap aws://<account>/ap-southeast-2` (one-off)
- A verified SES domain identity for `automateai.co.nz` in the target region (production mode if you want to send to addresses outside the allowlist)

### 2. Install dependencies

```bash
cd infrastructure && npm install
cd ../backend     && npm install
cd ../frontend    && npm install
```

### 3. First deploy (creates secrets as placeholders)

```bash
cd infrastructure
npx cdk deploy
```

Capture the outputs: `ApiEndpoint`, `CloudFrontDomain`, secret ARNs.

### 4. Seed the secrets

```bash
# Anthropic API key
aws secretsmanager put-secret-value \
  --region ap-southeast-2 \
  --secret-id <AnthropicSecretArn> \
  --secret-string '{"apiKey":"sk-ant-..."}'

# Allowed email list (JSON array, the stack defaults to ["andy@automateai.co.nz"])
aws secretsmanager put-secret-value \
  --region ap-southeast-2 \
  --secret-id <AllowedEmailsSecretArn> \
  --secret-string '["andy@automateai.co.nz","other@automateai.co.nz"]'
```

The JWT secret is auto-generated on first deploy. Nothing to do.

### 5. Build the frontend with the deployed API URL

```bash
cd frontend
echo "VITE_API_BASE_URL=<ApiEndpoint>" > .env.production.local
npm run build
```

### 6. Deploy again to push the frontend bundle

```bash
cd ../infrastructure
npx cdk deploy
```

The `WebConstruct` reads `../frontend/dist` and uploads it to the CloudFront-fronted bucket. Browse to `https://<CloudFrontDomain>`.

### 7. Sign in

Visit `https://<CloudFrontDomain>`, enter `andy@automateai.co.nz`, type the six-digit code that arrives via SES.

## Local development

### Backend

The Lambdas have no local server. To exercise a handler locally, write a small driver script or call the handler module directly from `tsx`. Tests are not bundled in v1.

### Frontend

```bash
cd frontend
echo "VITE_API_BASE_URL=<ApiEndpoint>" > .env.development.local
npm run dev
```

### Infrastructure

```bash
cd infrastructure
npx cdk synth     # validate template
npx cdk diff      # see what will change
npx cdk deploy
```

## Operating notes

- Generation jobs (`scan`, `topics`, `blog`, `social`, `assets`, `regenerate_post`) are async. The dispatcher writes a `JOB#<jobId>` row and async-invokes the worker Lambda; the frontend polls `GET /jobs/{jobId}` every 2 seconds.
- Worker timeout is 15 minutes (MVP setting). Tune downward once typical durations are known.
- Token usage is logged per Claude call as structured JSON: `event=claude_usage, model, kind, inputTokens, outputTokens, cachedTokens`. CloudWatch Insights query:
  ```
  fields @timestamp, model, kind, inputTokens, outputTokens, cachedTokens
  | filter event = "claude_usage"
  | sort @timestamp desc
  ```
- The `STATS` view is dummy data (`backend/src/handlers/stats/get.ts` returns deterministic numbers seeded by query parameters). v1.1 will swap in real Meta / TikTok / LinkedIn integrations behind the same shape.
- `ENABLE_REAL_ASSETS=false`: image and video generation only produces prompts and scripts. Set to `true` and wire a provider later.
- DDB table has Point-in-Time Recovery on and `RemovalPolicy.RETAIN`. `cdk destroy` will not delete data.

## House style

- Region: New Zealand. UI copy uses NZ English (`organisation`, `colour`, `optimise`, `customise`, `programme`).
- No em dashes anywhere in code comments, UI copy, or generated content. The backend strips them from Claude output via `backend/src/lib/style.ts`.
- No emoji in the interface or generated content.
- Editor: vi.

## Tags

Every resource is tagged `ClientName=AutomateAI` and `Project=ContentForge` (applied at the CDK app level).

## Build sequencing (for future contributors)

1. CDK skeleton, auth, workspaces CRUD
2. Site scan + topic suggestion
3. Blog generation + editor
4. Social variants
5. Asset stubs
6. Stats dashboard (dummy data)
7. Copy pass, deployment, this README

v1 is feature-complete on all seven. v1.1 swaps real asset providers and real performance integrations behind the existing contract.
