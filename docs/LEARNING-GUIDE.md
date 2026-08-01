# Learning guide

## 1. Trace one upload end to end

Open browser developer tools and upload a small Markdown file. Identify these two network requests:

1. `POST /uploads` includes a Cognito ID token and returns a five-minute URL.
2. `PUT https://<bucket>.s3...` sends the bytes directly to S3 and does not pass through API Gateway or Lambda.

Then inspect the EventBridge rule and Processor Lambda log. The important lesson is that control traffic (requesting permission to upload) and data traffic (the file bytes) use separate paths.

## 2. Inspect the JWT boundary

Copy the ID token from browser storage only in your disposable environment and decode it locally with a JWT viewer. Do not paste a live token into a public website. Find:

- `iss`: the Cognito user pool URL that API Gateway trusts.
- `aud`: the app client that API Gateway trusts.
- `sub`: the stable user id that the backend uses as row ownership.
- `exp`: the token expiration time.

Call `GET /documents` without the `Authorization` header and observe that API Gateway returns an error without invoking the API Lambda.

## 3. Understand the database choice

The project uses a single-AZ `db.t3.micro` RDS for PostgreSQL instance. Both Lambda functions attach to the same private subnets and open TLS-protected PostgreSQL connections with the `pg` driver. The database security group accepts port 5432 only from the Lambda security group.

The database master user uses IAM database authentication instead of a stored password. The Lambda execution role is allowed to call `rds-db:connect` for that exact database resource and username. The AWS SDK signer creates a short-lived token locally from the Lambda role credentials whenever the connection pool needs a new connection.

Tradeoffs:

- Advantage: `db.t3.micro` is eligible for the RDS Free Tier/free plan when the account qualifies.
- Advantage: IAM authentication removes the long-lived database password from the application.
- Advantage: the instance is private and its security group has no public CIDR ingress.
- Tradeoff: every warm Lambda environment owns a small connection pool, so high concurrency can exhaust a small database.
- Tradeoff: a provisioned RDS instance runs continuously; deleting the stack when you finish is important.

The private subnets have an S3 gateway endpoint so the API Lambda can delete S3 objects without a NAT gateway. This endpoint type has no hourly charge. For a production iteration, add RDS Proxy, use a non-master application role, and apply schema migrations during deployment rather than from request handlers.

## 4. Observe asynchronous consistency

The API writes a `pending` row before returning the presigned URL. S3 accepts the file and asynchronously invokes the processor, which changes the row to `ready`. This creates useful failure experiments:

- Request an upload URL but never use it: the row stays `pending`.
- Upload with the wrong signed header: S3 rejects the request.
- Temporarily deny the processor’s `rds-db:connect` permission: EventBridge/Lambda retries the event.

Design an EventBridge scheduled cleanup Lambda that deletes pending rows older than one hour. Do not deploy it until you can explain how it avoids deleting an upload still in progress.

## 5. Verify tenant isolation

Create two users with two email addresses. Upload one file as each user and verify that each account lists only its own record. In the backend, locate every query that includes `owner_sub = $1` (or another numbered parameter).

Try changing a document id in the DELETE URL. The query still combines the id with the authenticated user’s `sub`, so another user’s object key is never returned.

## 6. Add passkeys

Email OTP is the implemented new authentication method. For an advanced extension, add passkeys:

1. Add `WEB_AUTHN` beside `EMAIL_OTP` in the user pool `AllowedFirstAuthFactors`.
2. Configure a Cognito managed-login domain and WebAuthn relying-party settings.
3. Add a first-factor selector to the React client.
4. Invoke Amplify’s `USER_AUTH` flow with `preferredChallenge: "WEB_AUTHN"`.
5. Keep email OTP available for users without a registered passkey.

Passkeys provide phishing-resistant public-key authentication, while email OTP security still depends on the user’s email account.

## 7. Production-hardening backlog

- Restrict API and S3 CORS to the deployed web origin.
- Add malware scanning and file-signature validation before trusted processing.
- Add an S3 download endpoint that creates short-lived GET URLs for ready documents.
- Add database migrations rather than lazy `CREATE TABLE IF NOT EXISTS` calls.
- Add an SQS queue and dead-letter queue between S3 and processing for visibility and replay control.
- Add CloudWatch alarms for Lambda errors, API 5xx responses, and database capacity.
- Enable point-in-time recovery, deletion protection, multi-environment promotion, and retained backups for non-learning data.
- Add WAF/rate limits and structured security audit events.

## Official references

- [Process S3 event notifications with Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-s3.html)
- [Using Lambda with Amazon RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html)
- [IAM database authentication for RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.IAMDBAuth.html)
- [Connect to private RDS PostgreSQL from a CloudShell VPC environment](https://docs.aws.amazon.com/hands-on/latest/connect-to-private-amazon-rds-for-postgresql-from-aws-cloudshell/connect-to-private-amazon-rds-for-postgresql-from-aws-cloudshell.html)
- [Cognito authentication flows](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html)
- [Cognito feature plans](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-sign-in-feature-plans.html)
- [AWS SAM developer guide](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam.html)
