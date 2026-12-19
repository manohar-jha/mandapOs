# Cloud and venue integration

The hosted demo runs in Mumbai (ap-south-1). The mandapos-demo stack serves the planner and private storage. The mandapos-identity-email stack manages Cognito.

[View the architecture](aws-architecture.svg) · [Open the planner](https://9m3g5byc8e.execute-api.ap-south-1.amazonaws.com/)

## Venue integration

```js
import { getVenue, forecast, sun } from '../shared/wedding.js';
const settings = { city: 'Jaipur', date: '2026-12-20', venueId: 'courtyard' };
const { tables, buildings } = getVenue(settings.venueId);
const sunMinutesByTable = forecast(660, settings);
// Existing call in app/main.js now updates both 3D shadows and 2D shading:
map.update(660, 'T07', settings);
```

One-argument `forecast(660)` and `sun(660)` retain Delhi / 2026-12-20.
The courtyard geometry, table IDs and guest IDs are unchanged. Supported cities:
Delhi, Jaipur and Lucknow. Dates must be actual YYYY-MM-DD calendar dates; invalid
cities, venues and dates throw RangeError. Start time is integer IST minutes
0–1439; the forecast covers the next 60 minutes, including across midnight.
`sun` also accepts fractional minutes for midpoint sampling. The renderer shows
instantaneous light; scores count the following hour, so these are not the same quantity.

## Cloud release gates

Only fictional data belongs in this demo. The default build has no sign-in settings.
Node 24.16 and SAM CLI 1.175 passed the local checks below. The target runtime
is Node 22. Live checks covered Cognito sign-in, save and reopen, owner isolation, conflicting writes and CloudWatch metrics. The four-mode release also passed desktop and mobile-width browser checks.

```sh
npm ci
npm test
sam validate --lint -t template.yaml --region ap-south-1
sam validate --lint -t infra/identity.yaml --region ap-south-1
sam build
```

Build from a clean checkout. Only handler.cjs, index.html and manifest.json belong
in dist. Compare the staged files in both .aws-sam/build functions against dist.
The two functions share the same package. The public role has no table rights or table environment value.
A scoped esbuild loader packages @aws-sdk/client-dynamodb 3.1194.0 for the
storage adapter. Do not rely on the runtime copy. The independent
loopback test exercises real SDK serialization with fake credentials and a mock
service. PR #6's standalone prototype interception targets an external SDK copy.
Use the isolated test in tests/infra.test.js for the bundle.

## Change sets in Mumbai

Get the owner's explicit approval for the account, costs, endpoints, artifact
bucket, roles and resources before the commands below. Use the approved CLI
profile in AWS_PROFILE, set AWS_REGION=ap-south-1 and confirm the account
privately with aws sts get-caller-identity. Do not publish account details.
Stop if either stack name is already in use by another project. The commands
use a POSIX shell. SAM's --resolve-s3 may create a managed artifact stack
and bucket even with --no-execute-changeset.

1. Create a preview of the public service only.

```sh
sam deploy --stack-name mandapos-demo --region ap-south-1 --resolve-s3 \
  --capabilities CAPABILITY_IAM --no-execute-changeset \
  --parameter-overrides EnableWeddingStorage=false
```

Expect one HTTP API and default stage, GET / and POST /optimize, one 512 MB
Lambda with a 10 s timeout, execution role, two invoke permissions and a
seven-day log group. For every step review the change set in CloudFormation,
including replacements, IAM, and deletion risks. Execute only the approved
set and wait for completion before reading stack outputs. Never repeat the
public-only step on a storage-enabled stack. It would delete the table.

2. Verify PlannerUrl in HTTPS and set PLANNER to that exact output including
the trailing slash. Preview the independent identity stack.

```sh
aws cloudformation deploy --stack-name mandapos-identity-email --region ap-south-1 \
  --template-file infra/identity.yaml --parameter-overrides PlannerUrl="$PLANNER" \
  --no-execute-changeset
```

Cognito fixes required attributes at pool creation. The email-required
stack uses its own domain so the original pool remains available for rollback.
Before switching issuers, check the original pool for users and the table for
saved weddings. With existing records, plan a migration first because storage
ownership depends on the issuer and user ID.

Expect a Cognito Lite pool, hosted domain, resource server and public code
client. The identity update opens public self-registration with an email code
and enables recovery through verified email. Check the change set for pool
replacement and review delivery quotas before enabling public access. Keep
the existing pool, domain and client. After updating the identity stack,
rerun `node infra/outputs.js` and rebuild the hosted app. The `AccountAccess`
output enables registration and recovery links only on updated deployments.
Test registration and recovery with an inbox you control. Verify that signup
collects email and that the code arrives. The account owner handles passwords privately.
Verify discovery, callback, S256 PKCE, client ID, issuer, expiry and the
mandapos/weddings access scope with an approved OAuth test client using the
registered callback. Do not log tokens or paste authorization redirects.
The [gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)
checks client_id when aud is absent. Require the custom scope so an ID token
cannot authorize a wedding request. Keep storage off if any check fails.

3. After authentication and local owner checks pass, set ISSUER and CLIENT
from the identity stack Issuer and ClientId outputs. Use this same command
for every storage-enabled update, including the hosted frontend release.

```sh
sam deploy --stack-name mandapos-demo --region ap-south-1 --resolve-s3 \
  --capabilities CAPABILITY_IAM --no-execute-changeset \
  --parameter-overrides EnableWeddingStorage=true JwtIssuer="$ISSUER" JwtAudience="$CLIENT"
```

Expect a second HTTP API and stage, JWT authorizer, GET/PUT /weddings/{id},
storage Lambda, invocation permissions, seven-day logs and a separate role
limited to GetItem and PutItem on the encrypted on-demand table. WEDDINGS_TABLE
names that table. Its string key is id. The conditional write compares owner
and version. Only the exact planner origin gets CORS access. Test preflight
with Authorization and Content-Type and check rejection of another origin.
Missing or expired tokens and tokens without scope must fail before Lambda.
Verify the second identity cannot read or overwrite the first identity's
record. Use a fictional v0 create, GET v1, two concurrent v1 PUTs (200/409),
then GET v2. The public API must return 404 for /weddings/test.

4. Generate the public frontend settings from the deployed outputs. Check the
printed clientId, authorizeUrl, tokenUrl, storageOrigin and scope. Keep the
generated file outside source control. Build and repeat step 3 with the same
parameters. Reject unexpected changes to URLs or table identity.

```sh
node infra/outputs.js
MANDAPOS_PUBLIC_OUTPUTS=.env.public-outputs.json npm run build
sam build
```

Use a separate clean build for offline use. Running npm test rebuilds dist
without hosted settings by default. For rollback, redeploy the last known
good build using the same storage parameters.

## Live acceptance

- Open the planner on desktop and mobile. Verify 3D shadows, camera controls,
  2D fallback, and the 90-minute delay. T07 goes from 60 to zero sun minutes.
  POST /optimize should return 200 and move G001 to T02 after review. Check
  explanations, Impact 31 to 64 matches, five accessible seats, Cancel, Apply
  and CSV. Malformed JSON should return 400.
- Check popup sign-in and storage save/reopen, including conflict recovery.
  Sign-out clears only this page's session. Use separate browser profiles for
  different identities. Confirm the anonymous fictional demo still works.
- Inspect CloudWatch for Seating run and MandapOS metrics SolveTime, GuestsMoved,
  UnresolvedPlans, MatchedBefore and MatchedAfter. Verify the service dimension
  and absence of names, IDs, bodies, credentials and tokens. Do not enable
  request-body logging. Record only counts, time and pass/fail.

## Cost and removal

Illustrative 24-hour Mumbai demo before allowances, in USD. For 10,000 small
requests at 100 ms and 512 MB, Lambda compute and requests cost about $0.0103
and HTTP API about $0.0105. Five continuously emitted metrics cost about $0.05
for a day and 20 MB logs about $0.0134. A thousand 32 KB writes and a thousand
strong reads cost about $0.024. A thousand page loads transfer about 0.76 GB.
Budget under $1 at this usage with two direct Cognito users and small artifacts.
Transfer, retention, regional rates and account usage affect billing. Throttling
is best effort. Public traffic has no fixed cost ceiling. Use a billing alert
and check usage. See [Lambda](https://aws.amazon.com/lambda/pricing/),
[HTTP API](https://aws.amazon.com/api-gateway/pricing/),
[CloudWatch](https://aws.amazon.com/cloudwatch/pricing/),
[DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/) and
[Cognito](https://aws.amazon.com/cognito/pricing/).

After the demo get deletion approval and export needed fictional records.
Run sam delete --stack-name mandapos-demo --region ap-south-1 followed by
aws cloudformation delete-stack --stack-name mandapos-identity-email --region ap-south-1.
Wait for deletion and verify both APIs, functions, roles, table, logs, domain
and pool are gone. Inspect versioned SAM artifacts and remove only this demo's
objects with approval. Preserve shared buckets. No automatic expiry is set.
