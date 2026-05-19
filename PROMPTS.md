# Prompts used to build ContentForge

This document captures the prompts and briefs used to take ContentForge from zero to a deployed MVP in a single session. It is intended as study material for workshop attendees. The flow was:

1. The user gave the build brief.
2. The assistant clarified, agreed on the architecture, and wrote two anchor documents the agents would read: `PRD.md` and `API_CONTRACT.md`.
3. Three sub-agents were dispatched in parallel against those anchor docs: one for infrastructure (CDK), one for backend (Lambdas), one for frontend (React SPA).
4. After deploy, a handful of debugging passes fixed runtime issues that only surfaced on AWS.

## 0. House style applied to every prompt

- Stack is non-negotiable: AWS CDK v2 + API Gateway HTTP API + Lambda Node 22 arm64 ESM + DynamoDB single-table + S3/CloudFront + React 18 + Vite + Tailwind.
- Region: `ap-southeast-2` (Sydney).
- All UI copy in New Zealand English.
- No em dashes anywhere.
- No emoji in the interface.

These appeared in every brief because they govern output quality. They were also enforced post-hoc in the Claude wrapper (`backend/src/lib/style.ts`) and verified via grep before commit.

## 1. The original build brief (user to assistant)

The single message that kicked off the session. The full text lives in `PRD.md` (cleaned up after the typo pass). The structure was:

1. **What we're building** (one paragraph framing).
2. **Stack** (eight non-negotiable bullets).
3. **Out of scope for v1** (so the assistant didn't over-build).
4. **Core entities** (Workspace, Scan, Topic, Package, Post variant, Asset).
5. **Functional requirements** (per area: auth, workspaces, scan, blog, social, assets, dashboard).
6. **Architecture** (DDB key table, Lambda timeouts, S3/CloudFront, Secrets Manager).
7. **Project layout** (the directory tree as a fence).
8. **UI direction** (Linear/Vercel/Notion references, Fraunces + Inter Tight, `#3498DB` accent).
9. **Build sequencing** (seven phases).
10. **Constraints** (ESM, NZ English, max_tokens, log token usage, every handler wraps in try/catch).
11. **What I want from you first**: confirm read, propose stack file structure, propose GSI1 access patterns, propose package-editor UX. Then await greenlight before any code.

**Why this prompt worked**: it gave the assistant license to spend the first turn aligning on architecture instead of producing code immediately. It also constrained the stack so the assistant wasn't tempted to make framework choices.

## 2. Architecture clarification turn (assistant to user)

Before any code, the assistant returned:

- Ambiguities and typos found in the brief (with proposed interpretations).
- Eight substantive open questions, the most consequential being: **API Gateway has a 29s timeout but generation Lambdas need minutes, so we need an async job pattern**. The assistant proposed: dispatcher writes a `JOB#` row, async-invokes a single worker Lambda, frontend polls `GET /jobs/{jobId}`. The user accepted.
- A proposal for a **single CDK stack composed of five constructs** (`secrets`, `data`, `auth`, `api`, `web`) rather than split stacks.
- Three explicit GSI1 access patterns with what each enables.
- An 8-bullet package-editor UX flow.

This turn never wrote code. Its only job was to surface decisions the user would need to ratify.

## 3. Anchor documents written before any agent ran

Once the user greenlit the proposals, the assistant wrote two files into the repo before dispatching anyone. Each subsequent agent was told to read both of these first. They are the contract.

- **`contentforge/PRD.md`** the product brief, cleaned of typos.
- **`contentforge/API_CONTRACT.md`** authoritative reference for routes, response shapes, DDB keys, env var names, and the verbatim TypeScript type definitions. **All three agents and both packages copied these types verbatim**, which is why backend types and frontend types never drifted.

The contract doc was the single most important artefact of the session. Without it, three parallel agents would have produced three incompatible type systems.

## 4. The three agent dispatch prompts (parallel)

All three agents launched in a single turn so they ran concurrently. Each prompt:

- Named the two documents to read first (PRD + contract).
- Restricted scope to exactly one directory (`infrastructure/`, `backend/`, or `frontend/`).
- Forbade touching the other two directories.
- Listed the files to create with one-line per file describing intent.
- Called out the specific gotchas the assistant knew would bite (e.g. NodejsFunction ESM bundling settings, NZ English post-processor, three-pane grid spec).
- Required a written summary on completion listing files created and decisions made beyond the brief.

### 4a. Infrastructure agent

> You are building the AWS CDK infrastructure for an internal content-generation web app called ContentForge. Read these first and follow them exactly:
> - `contentforge/PRD.md`
> - `contentforge/API_CONTRACT.md`
>
> Your scope is ONLY the `infrastructure/` directory. Do not touch backend/ or frontend/.
>
> Produce a CDK v2 TypeScript app, single stack named `ContentforgeStack`, composed of constructs. All resources tagged `ClientName=AutomateAI` and `Project=ContentForge`. Region `ap-southeast-2`.
>
> Files: `bin/app.ts`, `lib/contentforge-stack.ts`, `lib/constructs/{secrets,data,auth,api,web}.ts`, `cdk.json`, `tsconfig.json`, `package.json`.
>
> Specifics:
> - Lambdas: use `NodejsFunction` with `Runtime.NODEJS_22_X`, `Architecture.ARM_64`, ESM bundling, externalModules `['@aws-sdk/*']`.
> - Routes per the API contract; one handler file per route. Plus one worker Lambda (no HTTP), invoked async by dispatchers.
> - Worker: 15 min, 1024 MB. Dispatchers: 29s, 512 MB. CRUD: 30s, 512 MB. jobs/get: 10s, 512 MB.
> - Env vars on every Lambda: TABLE_NAME, JWT_SECRET_ARN, ANTHROPIC_SECRET_ARN, ALLOWED_EMAILS_SECRET_ARN, SES_FROM_ADDRESS, ASSETS_BUCKET, WORKER_FN_NAME, ENABLE_REAL_ASSETS=false, OPUS_MODEL=claude-opus-4-7, HAIKU_MODEL=claude-haiku-4-5-20251001.
> - IAM grants: table.grantReadWriteData + secrets.grantRead on every Lambda. Assets bucket read/write to worker + packagesCreate + packagesPatch. SES sendEmail on otpRequest only. Dispatcher → worker grantInvoke.
> - HTTP API: no authorizer at API Gateway level (handlers call requireSession internally). CORS allow all.
> - Web hosting: S3 bucket private + CloudFront with OAC. 403/404 → /index.html (200). BucketDeployment from ../frontend/dist; skip with a warning if dist doesn't exist.
> - Outputs: API endpoint, CloudFront domain, table name, bucket name, all three secret ARNs, worker function name.
> - Tags at app level via `Tags.of(app).add(...)`.
> - User explicitly said "large timeouts for the MVP". Use 15 min on workers. Don't shorten.
> - Write `infrastructure/README.md` with deploy steps.
> - Return a short summary of files created and decisions beyond the brief.

### 4b. Backend agent

> You are building the backend (Lambda handlers + shared lib) for ContentForge.
>
> Read `PRD.md` and `API_CONTRACT.md`. Scope: only `backend/`.
>
> ESM Node 22, TypeScript strict, `"type": "module"`, relative imports use `.js` extensions.
>
> Dependencies: `@aws-sdk/client-{dynamodb,lib-dynamodb,ses,secrets-manager,lambda,s3}`, `@anthropic-ai/sdk`, `cheerio`, `ulid`, `jose`, `zod`.
>
> Shared lib in `src/lib/`:
> - `env.ts` typed access to env vars; throw on missing required ones at boot.
> - `ids.ts` `newId()` lowercase ULID.
> - `db.ts` DDB DocumentClient singleton + key builders per entity + helpers.
> - `secrets.ts` cached `getSecretJson<T>(arn)` with 5-min TTL.
> - `auth.ts` `signSession`, `verifySession`, `requireSession` using jose HS256 + 7-day expiry.
> - `http.ts` response builders + `handle(fn)` wrapper with try/catch + CORS headers.
> - `ses.ts` `sendOtpEmail(to, code)` plain text + simple HTML, NZ English, no em dashes.
> - `anthropic.ts` cached SDK client; helpers for `generateTopics`, `generateBlog`, `generateSocialVariants`, `generateImagePrompts`, `generateVideoScript`. Token usage logged per call as structured JSON. House-style post-processor strips em dashes and US spellings.
> - `scrape.ts` `scanSite(url)` BFS same-origin, max 20 pages, 8s per page, respect robots.txt, Cheerio extraction.
> - `types.ts` copy verbatim from API_CONTRACT.md.
> - `jobs.ts`, `invoke.ts`, `errors.ts`, `allowlist.ts`.
>
> Handlers in `src/handlers/`:
> - One per route per the contract.
> - Every protected handler calls `requireSession(event)` first.
> - Every handler exports `export const handler = handle(async (event) => { ... })`.
> - Plus `worker/handler.ts`: direct-invoke (no APIGW envelope), switches on `kind`, marks job running, does work, marks succeeded or failed.
>
> Dispatcher pattern: validate → create `JOB#` row → async-invoke worker with `{ jobId, kind, payload }` → return 202 `{ jobId }`.
>
> NZ English enforcement: in every Claude system prompt include "Use New Zealand English. Do not use em dashes. Do not use emoji." Plus a tiny post-processor.
>
> Return a summary of files created and decisions made beyond the brief. Do not run commands or install deps.

### 4c. Frontend agent

> You are building the frontend (React 18 + Vite + TypeScript + Tailwind) for ContentForge.
>
> Read `PRD.md` and `API_CONTRACT.md`. Scope: only `frontend/`.
>
> Goal: looks like Linear or Vercel would ship it, not a default Tailwind SaaS template.
>
> Deps: react, react-dom, react-router-dom v6, zustand, clsx, react-markdown, remark-gfm, recharts. Dev: vite, @vitejs/plugin-react, typescript, @types/react, @types/react-dom, tailwindcss, postcss, autoprefixer.
>
> Tailwind theme:
> - fontFamily: display Fraunces serif, sans Inter Tight system-ui
> - colors: ink (950/700/500/300), paper (50/100/200), accent `#3498DB` + accent-100 `#E4F1FB`, line `#E5E2D8`
> - rounded lg/xl/2xl, soft shadow, edge shadow
>
> Pages:
> - Login: centred card; email then OTP entry; quiet, Fraunces headline.
> - Workspaces: header + filter pills + grid of cards.
> - WorkspaceDetail: voice notes textarea (auto-save on blur), Scan button, topics grid, packages list.
> - PackageEditor: three pane (CSS grid `lg:grid-cols-12` with col-spans 5/4/3); left blog/topic, centre social tabs (LI/FB/IG/TT), right asset prompts.
> - Stats: filter chips, line + bar charts with recharts, dummy data, note pill at top.
>
> Components: Button, Input, Textarea, Card, Chip, Tabs, CopyButton, EmptyState, Spinner, TopBar, PackageStatusPill, PlatformIcon (monochrome SVGs).
>
> Lib: api.ts (auto-attach Bearer, throw on non-2xx, typed functions for every contract route), auth.ts (zustand store, persist token to localStorage), types.ts (copy verbatim from contract), usePolling.ts (polls `/jobs/{id}` every 2s until terminal), format.ts.
>
> Styling notes: paper-50 background, paper-100 cards with soft shadow and line border, no purple, no emoji, NZ English. Buttons: primary ink-950, secondary paper-100, ghost transparent. Inputs: 1px border line, focus accent.
>
> Return a summary of files created and decisions beyond the brief. Do not run commands or install deps.

## 5. Verification turn (no new code)

After all three agents finished, the assistant:

- Listed every file produced (`find . -type f`).
- Grepped every entry path in `infrastructure/lib/constructs/api.ts` against actual backend handler files (zero misses).
- Grepped the source tree for em dashes (one stray en dash in `PackageEditorPage.tsx`, fixed) and emoji (zero hits).
- Verified user-facing copy used NZ English (organisation, colour, optimise).
- Wrote the top-level `README.md`.

## 6. Deploy turn

The user provided an STS command (`aws sts get-session-token --profile root ...`) and said "build it locally, deploy to AWS for me, large timeouts for the MVP".

The assistant:

1. Created a task list (Get STS → npm install → bootstrap → deploy 1 → build frontend → deploy 2 → seed Anthropic key).
2. Ran the STS command, parsed JSON, exported env vars.
3. Installed deps in three packages in parallel.
4. Ran `cdk synth`. Fixed three issues found during synth:
   - `NodejsFunction` needed explicit `projectRoot`, `depsLockFilePath`, `tsconfig` because the CDK app and handler source live in different package roots.
   - Backend type error in `lib/jobs.ts`.
   - `esbuild` not present; added to backend devDeps.
5. Ran `cdk deploy`. Hit a CFN circular dependency. Root cause: `worker.addEnvironment('WORKER_FN_NAME', this.worker.functionName)` self-referenced the worker, plus the worker token leaked into every other Lambda's env. Replaced with a literal physical name.
6. Disabled the CFN-managed SES `CfnEmailIdentity` because `automateai.co.nz` already existed in this account (would error `AlreadyExists`).
7. Deploy succeeded.
8. Built the frontend with the deployed API URL.
9. Second deploy uploaded the SPA via BucketDeployment.
10. Seeded the Anthropic API key into Secrets Manager.

## 7. Runtime debugging passes

Six issues only surfaced after deploy. Each was diagnosed from CloudWatch logs or browser dev-tools, then fixed with a targeted prompt or edit. The pattern across all six: read the actual error, identify root cause, change one thing, redeploy.

### 7a. `ulid` package crashed at module load

Error: `secure crypto unusable, insecure Math.random not allowed`. The `ulid` library's PRNG detection fails inside Lambda Node 22 ESM. **Fix**: replaced the dep with a 25-line inline ULID generator using `node:crypto.webcrypto.getRandomValues`.

### 7b. Worker couldn't init: `Dynamic require of "buffer" is not supported`

`cheerio` → `encoding-sniffer` → `iconv-lite` → `safer-buffer` does `require('buffer')` at load time. esbuild's ESM output forbids dynamic require. **Fix**: added `banner` to the NodejsFunction bundling options:
```
import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);
```

### 7c. Social generation returned malformed JSON

Error: `Unterminated string in JSON at position 4078`. The legacy approach of asking Claude for JSON in text + parsing the text response is fragile. **Fix**: switched `jsonCall` to use Anthropic's tool use API. Claude returns its answer as the input to a single `result` tool, validated against an `input_schema`. Structurally guaranteed valid JSON.

### 7d. Tool use returned empty fields (`body: ""`)

The first tool-use refactor used a permissive `additionalProperties: true` schema, giving Claude no field names to fill in. **Fix**: added an explicit JSON Schema per caller (topics, blog, social, image_prompts, video_script) with `required` arrays and `enum`s where applicable. Then bulk-deleted the 8 empty `PostVariant` rows from DDB.

### 7e. Package editor: right pane overlapping centre pane

Long unbreakable text (`ENABLE_REAL_ASSETS=false`) in the right pane pushed its column wider than its share because CSS grid items default to `min-width: auto`. **Fix**: added `min-w-0` to all three `<section>` wrappers.

### 7f. Workspace modal: dozens of "value '#f' does not conform to format" warnings

The `<input type="color">` shared state with a free-form text input. Each character typed into the text input was forwarded as a partial value to the color input, which rejected it. **Fix**: derived the color input's `value` prop through a hex-regex check, falling back to the default accent when invalid.

### 7g. `cache_control cannot be set for empty text blocks`

When `generateSocialVariants` ran on a package whose blog hadn't been generated, `bodyMarkdown` was empty, but `jsonCall` still pushed it as a cached text block. Anthropic rejects empty text blocks with `cache_control`. **Fix**: filter empty cache refs in `jsonCall` before sending.

## 8. Sanitisation pass (this turn)

User: "stanatise this project. remove API keys and the sts outputs from the chat history etc."

Actions:
- Grepped source for the Anthropic key fragment, AWS account ID, STS access key prefix, secret ARN suffixes. **Source is clean.** Only `sk-ant-...` placeholders in two READMEs (documentation, not real keys).
- Deleted `/tmp/contentforge-creds.sh`, `/tmp/contentforge-sts.json`, all `/tmp/cdk-deploy-*.log`, `/tmp/worker-smoke.json`, and `contentforge/frontend/.env.production.local`.
- Wrote `.gitignore` excluding `node_modules`, `cdk.out`, `dist`, `.env*` (except `.env.example`), logs.
- Wrote a redaction cheatsheet for the chat transcript (kept outside the repo so it doesn't get committed).

## What to take away

1. **Anchor documents are the single highest-leverage artefact.** Three parallel agents with a shared contract produce one coherent system. Three parallel agents without a shared contract produce three incompatible systems.
2. **Prompt the architecture before you prompt the code.** The first assistant turn used zero tool calls and zero code; it just surfaced decisions.
3. **Constrain scope hard.** Each agent had one directory and a "do not touch the others" instruction. They didn't.
4. **Tell the agents to read first.** Every agent prompt began with "Read these first and follow them exactly".
5. **Tool use beats text parsing.** For any structured output from an LLM, give it a tool with an `input_schema`. Don't ask it for JSON in prose.
6. **Bundling errors only show up in the runtime.** `cdk synth` succeeds where real Lambda invocation fails. Cold-start logs are essential.
7. **CSS grid items have `min-width: auto` by default.** Add `min-w-0` whenever content might be wider than its column.
