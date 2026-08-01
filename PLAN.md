# AWS Study Vault — implementation plan

## Goal

Build a small, deployable learning application where an authenticated user uploads study files, AWS processes each upload, and searchable file metadata is stored in a relational database.

> Assumption: “AWS C3” means Amazon S3. C3 is an older EC2 instance family, while S3 is a service and fits the requested S3 + RDS + Lambda learning stack.

## Architecture

1. A React web client signs users up and in with **Amazon Cognito passwordless email OTP**.
2. The client sends the Cognito JWT to an **Amazon API Gateway HTTP API**.
3. A JWT authorizer rejects unauthenticated requests before they reach Lambda.
4. A Lambda function creates short-lived, user-scoped **Amazon S3 presigned upload URLs**.
5. Uploading a file under `incoming/<cognito-sub>/...` emits an S3 object-created event through Amazon EventBridge.
6. A second Lambda function validates the key and writes file metadata to a **single-AZ, free-tier RDS for PostgreSQL instance** over a private VPC connection.
7. API Lambda functions list and delete only the signed-in user’s records.

## Authentication choice

Use Cognito’s newer choice-based `USER_AUTH` flow with email one-time passwords instead of a traditional username/password login. The user pool uses the Essentials feature plan, which is required for passwordless first factors. An optional extension adds WebAuthn/passkeys later.

Because no earlier AWS project code was available locally, “not used previously” cannot be proven automatically. Email OTP is selected as a deliberately modern, less commonly used Cognito flow and is clearly isolated so it can be replaced.

## Implementation phases

1. **Infrastructure as code** — AWS SAM/CloudFormation resources for Cognito, HTTP API, VPC-attached Lambdas, private S3 storage, RDS PostgreSQL, IAM, logging, and outputs.
2. **Backend** — TypeScript Lambda handlers for presigning uploads, processing S3 events, listing files, and deleting files; shared authorization and database helpers.
3. **Frontend** — React + Vite interface for passwordless sign-up/sign-in, upload, status, list, and delete.
4. **Developer workflow** — scripts to install, test, build, deploy, generate frontend configuration from stack outputs, and remove the stack.
5. **Learning guide** — architecture walkthrough, exercises, security decisions, cost warnings, troubleshooting, and cleanup.
6. **Verification** — unit tests, TypeScript checks, production builds, and `sam validate`.

## Definition of done

- `npm test` and both TypeScript builds pass.
- `sam validate --lint` or `sam validate` accepts the template locally.
- No credentials, account IDs, fixed bucket names, or generated secrets are committed.
- Every data path is scoped to the Cognito `sub` claim.
- The README includes deployment, manual test, cost, and teardown instructions.
