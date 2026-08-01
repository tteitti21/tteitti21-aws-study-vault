# AWS Study Vault

AWS Study Vault is a guided full-stack learning project built around **Amazon S3, AWS Lambda, Amazon RDS, and passwordless Amazon Cognito authentication**. A signed-in user uploads a study file directly to private S3 storage. An S3 event invokes Lambda, and the file’s metadata moves from `pending` to `ready` in a standard RDS for PostgreSQL instance.

The project lives at `C:\aws-study-vault` and uses AWS SAM so the infrastructure is repeatable rather than a sequence of console clicks.

## What you will learn

- How Cognito email OTP implements a passwordless `USER_AUTH` flow.
- How API Gateway verifies JWTs before invoking Lambda.
- How a Lambda creates a short-lived S3 presigned URL without exposing AWS credentials.
- How an S3 object-created event routes through EventBridge and invokes a second Lambda asynchronously.
- How VPC-attached Lambda functions use PostgreSQL with short-lived IAM database authentication tokens.
- How a free S3 gateway endpoint lets private Lambda functions reach S3 without a NAT gateway.
- How ownership is enforced with Cognito’s stable `sub` claim.
- How SAM/CloudFormation wires permissions with least-privilege IAM policies.

## Architecture

```text
React browser
  │  Cognito email OTP → ID token
  │
  ├─ POST /uploads ─→ API Gateway JWT authorizer ─→ API Lambda
  │                                                   ├─ pending row → RDS PostgreSQL (IAM auth)
  │                                                   └─ 5-minute S3 presigned URL
  │
  ├─ PUT presigned URL ─────────────────────────────→ private S3 bucket
  │                                                       │ ObjectCreated (incoming/ only)
  │                                                       ▼
  │                                                  EventBridge rule
  │                                                       ▼
  │                                                  Processor Lambda
  │                                                       │ ready row
  │                                                       ▼
  └─ GET /documents ────────────────────────────────→ RDS PostgreSQL
```

See [PLAN.md](./PLAN.md) for the implementation plan and [docs/LEARNING-GUIDE.md](./docs/LEARNING-GUIDE.md) for exercises and design decisions.

## Prerequisites

- Node.js 22+
- AWS CLI v2 authenticated to a learning/sandbox AWS account
- AWS SAM CLI
- An AWS Region with RDS for PostgreSQL and `db.t3.micro` (the example uses `eu-north-1`)
- Permission to create CloudFormation, IAM, Lambda, API Gateway, Cognito, S3, EC2 networking, and RDS resources

Verify the tools and identity:

```powershell
node --version
aws --version
sam --version
aws sts get-caller-identity
```

## Install and verify locally

```powershell
Set-Location C:\aws-study-vault
npm install
npm test
npm run check
npm run sam:validate
npm run sam:build
```

`sam validate --lint` may require AWS credentials because the linter resolves CloudFormation specifications. Use `sam validate` if you only want the local transform check.

## Deploy the backend

Delete any empty failed stack record if necessary and wait for deletion before deploying the replacement architecture:

```powershell
aws cloudformation delete-stack --stack-name aws-study-vault-dev --region eu-north-1
aws cloudformation wait stack-delete-complete --stack-name aws-study-vault-dev --region eu-north-1
```

Run the guided deployment:

```powershell
Set-Location C:\aws-study-vault
npm run deploy
```

Suggested answers:

```text
Stack Name: aws-study-vault-dev
AWS Region: eu-north-1
Parameter StageName: dev
Parameter DatabaseInstanceClass: db.t3.micro
Confirm changes before deploy: Y
Allow SAM CLI IAM role creation: Y
Disable rollback: N
Save arguments to configuration file: Y
```

The deployment can spend several minutes creating the PostgreSQL instance and Lambda VPC network interfaces. `npm run deploy` runs a fresh `sam build` automatically before `sam deploy --guided`.

`db.t3.micro` and `db.t4g.micro` are listed by AWS as Free Tier choices for single-AZ RDS PostgreSQL, but “free-tier eligible” does not mean permanently free. New AWS Free plan accounts consume account credits, and the database runs continuously until you delete the stack. Check Billing and Cost Management after deployment and clean up when you finish. See the current [Amazon RDS Free Tier details](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html#Welcome.Concepts.FreeTier).

## Configure and run the web client

Generate the ignored frontend configuration from CloudFormation outputs, then start Vite:

```powershell
npm run configure -- --stack aws-study-vault-dev --region eu-north-1
npm run dev
```

Open the localhost URL shown by Vite.

1. Choose **Create account**, enter your email, and confirm the registration code.
2. Choose **Sign in** and enter the separate login OTP.
3. Upload a supported file up to 10 MB.
4. The row begins as `pending`; refresh after a few seconds to see `ready`.
5. Delete it to remove both the S3 object and RDS row.

The first API call also creates the database table and index. A newly deployed Lambda can take a little longer on its first VPC connection, so retry once if the initial request times out.

## Useful inspection commands

```powershell
aws cloudformation describe-stacks --stack-name aws-study-vault-dev --query "Stacks[0].Outputs"
sam logs --stack-name aws-study-vault-dev --name ApiFunction --tail
sam logs --stack-name aws-study-vault-dev --name ProcessorFunction --tail
```

The database is private and AWS Free plan accounts do not include RDS Query Editor. To inspect rows, connect from a temporary resource inside the VPC, such as the AWS CloudShell VPC environment described in the learning guide, and run:

```sql
SELECT id, owner_sub, original_name, size_bytes, status, created_at
FROM study_documents
ORDER BY created_at DESC;
```

## Cleanup

CloudFormation cannot delete a non-empty S3 bucket. Find the generated bucket, empty it, then delete the stack:

```powershell
$bucket = aws cloudformation describe-stacks `
  --stack-name aws-study-vault-dev `
  --query "Stacks[0].Outputs[?OutputKey=='UploadBucketName'].OutputValue | [0]" `
  --output text

aws s3 rm "s3://$bucket" --recursive
sam delete --stack-name aws-study-vault-dev --region eu-north-1
```

Deleting the stack permanently removes the database, its rows, Cognito users, secrets, and logs. This template intentionally uses `DeletionPolicy: Delete` for a disposable learning environment.

## Security notes

- The S3 bucket blocks all public access and encrypts objects at rest.
- Browser uploads use a five-minute presigned URL scoped to one generated key.
- API Gateway validates the Cognito issuer and app-client audience.
- Every SQL statement filters by the JWT’s immutable `sub`; users cannot choose their owner id.
- SQL values use PostgreSQL driver parameters rather than string concatenation.
- RDS uses IAM authentication for the master user. Lambda signs a fresh 15-minute token when opening a connection; there is no stored database password.
- RDS and Lambda share private subnets. The database security group accepts PostgreSQL only from the Lambda security group.
- The S3 gateway endpoint has no hourly endpoint charge and avoids adding a NAT gateway solely for Lambda-to-S3 calls.
- The EventBridge rule only accepts S3 `Object Created` events under `incoming/`, avoiding recursive event loops.
- CORS uses `*` for convenient localhost learning. Replace it with the exact production frontend origin before real use.
- File validation uses client-supplied metadata. A production extension should inspect file signatures and scan uploads before marking them trusted.

## Authentication recommendation

The implemented method is **Cognito passwordless email OTP**, a newer Cognito choice-based sign-in option that requires the Essentials tier. It avoids stored user passwords and demonstrates the `USER_AUTH` flow. Because no previous AWS project code was present on this machine, the repository cannot guarantee that you have never tried it before.

The user pool also lists `PASSWORD` as an allowed first factor for compatibility with Cognito's user-pool validation. The Study Vault client explicitly requests `EMAIL_OTP`, never collects a password, and creates users without passwords, so the application's actual sign-up and sign-in experience remains passwordless.

The strongest next experiment is **WebAuthn passkeys**. Add `WEB_AUTHN` to `AllowedFirstAuthFactors`, configure a Cognito domain/relying-party ID, and let the client select `WEB_AUTHN`. Keep email OTP as an account bootstrap or recovery path while learning. AWS documents the available first factors and feature-plan requirements in the [Cognito authentication flow guide](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html) and [UserPool SignInPolicy reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-cognito-userpool-signinpolicy.html).
