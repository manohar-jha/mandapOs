# Cloud and venue integration

Person 3 owns this document; target feature freeze: 20 December 2026, noon IST.
No AWS resources have been deployed by this branch.

## Venue handoff to Person 1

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

The current `app/planner.js` adapter already produces the same forecast for all
three cities and remains untouched. Person 1 should replace its duplicate solar
implementation with `estimate = forecast` (or a delegating function), reuse the
shared `cities`, and remove the obsolete “Visual shadows show Delhi” message in
`app/main.js` and README. No UI rewrite is needed. Keep explicit review/apply,
CSV export and browser storage unchanged. Venue returns shared geometry: treat it
as read-only, cloning before any future editor mutates it.

## Build evidence

Use Node 22 (tested locally with 22.18.0), `npm ci`, then `npm test`.
The test script rebuilds first. `dist/index.html` includes JS, CSS, fonts and
license credits; `dist/handler.cjs` bundles Powertools and all non-built-in
imports. `dist/manifest.json` records deterministic SHA-256 checksums. Deploy
only `dist/`, not source or node_modules. Rebuild after merging either teammate.

Run `npm test` to exercise the compiled app and Lambda without AWS. The
reproducibility check rebuilds into a temporary directory so concurrent tests
can keep reading the original dist files. The isolated Lambda check copies
the handler and HTML into a directory without node_modules.

For a focused offline and integration check after building, run
`node --test tests/infra.test.js tests/venue.test.js`. The standalone test
executes the embedded script in jsdom without an HTTP origin. A fetch call
fails the test. In-memory storage and captured Blob downloads let it check
save, reopen and actual CSV contents without touching a browser profile.
A separate canvas test checks 2D fill colors and pin selection across cities.

The storage test matches requests from the real planner client against the SAM
event paths and methods. An in-memory fixture supplies 404, first save, reopen
and two competing saves with one 409. This tests client behavior only. The
fixture cannot establish DynamoDB atomicity, ownership checks or JWT enforcement.

The original demo still gives T07 60 minutes at 11:00 and zero at 12:30. The
proposal moves Dadi from T07 to T02, moves 40 guests, improves matches 31/64 to
64/64, and preserves all five accessible assignments.

## Storage handoff to Person 2 (enablement blocked)

The proposed table contract is `WEDDINGS_TABLE` with a string partition key `id`
and no sort key or secondary index. Confirm this in Person 2's PR before enabling
storage; the current main handler does not implement persistence. No claim of
GET/PUT persistence or stale-write success is made by this branch.

`WeddingsTable` uses PAY_PER_REQUEST and server-side encryption. Only the separate
`WeddingStorage` function receives the environment variable and table-scoped
`dynamodb:GetItem` / `dynamodb:PutItem` permissions. Use conditional PutItem for
atomic optimistic concurrency; do not add Scan, wildcard resources or UpdateItem
unless the final backend implementation needs them and the policy is reviewed.

Required backend behavior before setting EnableWeddingStorage=true:

- Handle API Gateway HTTP API v2 `rawPath`, `pathParameters.id`, HTTP method and
  base64 bodies. GET /weddings/{id} returns the document or 404; PUT accepts the
  agreed document and returns `{id, version}`. New documents start at version 0,
  the first successful write returns 1, and a stale conditional write returns 409.
- Store an internal owner identity derived from validated
  `requestContext.authorizer.jwt.claims` (issuer plus subject). Never trust owner
  identity from a body or header. Enforce it on reads and in conditional writes;
  reject a different user without returning the wedding. Do not expose internal
  owner attributes in the wedding JSON. JWT authentication alone is not record
  authorization. Confirm the issuer's access-token/scope policy as part of this
  handoff; frontend login is not implemented here.
- Preserve `keepApartFrom` arrays and guest/table IDs, validate input and bound
  its size, keep POST /optimize backward compatible, and log only counts/status.
- Run two concurrent writes from the same version: exactly one succeeds and the
  other gets 409. Test 404, malformed data and cross-user denial with mocked
  DynamoDB locally, then repeat against an approved deployment.

Storage is a separate conditional HTTP API with a default JWT authorizer. It is
created only when EnableWeddingStorage=true AND JwtIssuer AND JwtAudience are
nonempty; otherwise table, function, storage API and its logs/outputs are absent.
No catch-all public route is defined. The public Planner function has no table
permissions. The issuer must be an existing trusted HTTPS OIDC provider with an
appropriate audience. See the [AWS SAM JWT example](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-controlling-access-to-apis-oauth2-authorizer.html).

Person 1's current relative `/weddings/{id}` fetch does not target this separate
StorageUrl and sends no bearer token. Keep server storage unavailable in the cloud
demo until Person 1 configures an authenticated storage client (and an exact
approved CORS origin if cross-origin), or the team agrees a same-origin routing
change. No permissive CORS is added here. Local loopback persistence remains
Person 2's responsibility. Browser save and offline optimization still work.

## Validation and deployment procedure

Local commands do not create AWS infrastructure:

```sh
npm ci
npm test
sam validate --lint --region ap-south-1
sam build
node server.js
```

SAM CLI can also run through `uvx --from aws-sam-cli sam ...` if it is not
installed. Set SAM_CLI_TELEMETRY=0 to disable CLI telemetry. The template uses the
Node.js 22 runtime and `handler.handler` resolves `dist/handler.cjs` as CommonJS
([Lambda handler documentation](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-handler.html)).
`sam build` stages the already bundled dist directory; run npm test first.

Deployment is not authorized by this task. After explicit approval for resources,
public endpoints, account and region, review the change set and run:

```sh
sam deploy --guided --region ap-south-1 --stack-name mandapos-demo
```

Leave EnableWeddingStorage=false for the demo. Do not enter issuer/audience and
enable storage until both teammates' handoff requirements above have passed.
SAM needs CAPABILITY_IAM for function roles. There is no custom domain, NAT
Gateway, database provisioned capacity, identity pool or provisioned concurrency.
The template limits HTTP APIs to a 2 request/sec rate with a burst of 5 and retains
function logs for seven days. Throttles are best effort, not a spend cap.

## Smoke tests and final integration checklist

- [x] Clean install baseline, deterministic rebuild and isolated bundled GET/POST.
- [x] Original Delhi 11:00/12:30 regression, 31→64 matches, five accessible seats.
- [x] Delhi/Jaipur/Lucknow, changed dates, leap day and midnight rollover.
- [x] 2D canvas shading and pin selection exercised with a fake DOM/canvas.
- [x] Powertools JSON logs/EMF contain counts and no fixture identities.
- [x] Storage condition truth table and least-privilege/JWT route tests.
- [ ] Person 1 switches to shared forecast/cities and removes outdated labels.
- [x] On loopback, visually check the WebGL shadow change at T07, drag to
  orbit, toggle the overhead view, zoom and reset.
- [x] On loopback, cancel the proposal and verify T07, apply a new proposal
  and verify T02, then trigger the CSV download. Check the emitted EMF values.
- [x] In the simulated standalone app, verify Cancel, Apply, both CSV states,
  save, change time and reopen the saved plan with no fetch requests.
- [x] Exercise the planner client against the local versioned storage fixture.
- [ ] Device check before presenting if available. Open dist/index.html directly
  with networking disabled and inspect the scene. On a device without WebGL,
  check 2D table selection. Local file storage depends on browser permissions.
- [ ] Person 2 confirms `id`/WEDDINGS_TABLE and tests storage/version/owner handling.
- [ ] After approved deployment only: GET PlannerUrl is HTML; POST /optimize with
  anonymous fictional fixture returns 200; malformed JSON returns 400. Inspect
  MandapOS EMF and Seating run log counts. Public /weddings/test must be 404.
- [ ] With approved private storage enabled: missing/invalid token is rejected by
  the gateway; valid access returns 404 for a missing record, PUT v0 returns v1,
  GET returns v1, stale PUT v0 returns 409, and another user cannot read or write.
  Repeat with two concurrent writes, then verify local edits survive conflict.

## Cost assumptions and cleanup

Prices vary by region/account and free-tier eligibility; do not assume free
usage. Illustrative US pricing from AWS's published examples, checked 18 Dec
2026: 10,000 Lambda invocations at 512 MB and 100 ms use 500 GB-seconds, about
$0.0083 compute plus $0.002 requests before allowances. At $1/million HTTP API
calls, 10,000 small requests add about $0.01. These figures exclude HTML transfer,
logs, storage and authentication. See [Lambda pricing](https://aws.amazon.com/lambda/pricing/)
and [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/).

Five continuously emitted custom metric series at an illustrative $0.30/metric
month can cost about $1.50/month before allowances, so metrics can exceed demo
compute costs; hourly proration and region pricing apply. Logs incur ingestion
and retention charges. Keep low-cardinality service dimensions, never wedding or
guest IDs. See [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/).

If enabled, DynamoDB bills on-demand requests and stored bytes. A full wedding
save consumes multiple 1 KB write units; reads are metered in 4 KB units.
For example, 1,000 saves of a 32 KB item consume 32,000 standard write units,
not 1,000. Use the selected region's current unit price. See
[DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/).
The large offline HTML is served on every page load; traffic/data transfer and
public endpoint abuse can dominate costs. Use an approved billing alert and
remove the demo promptly. No AWS cost has been incurred by local tests.

After the demonstration, export any fictional data that should be kept, then
review and run `sam delete --stack-name mandapos-demo --region ap-south-1` with
approval. The demo table/log groups use CloudFormation's default deletion
behavior; deletion or disabling storage removes those records. Confirm the stack,
APIs, functions, table and log groups are gone; review SAM's artifact bucket for
leftovers before deleting anything shared. Existing OIDC resources are external
to this stack and are not removed by it. Stop local servers with Ctrl+C.

## Local verification (18 December 2026)

- A clean `npm ci` reported zero audit findings. All 22 tests passed on Node 22.
- SAM CLI 1.175.0: `sam validate --lint --region ap-south-1` passed and `sam build`
  succeeded. The no-package.json staging message is expected: all dependencies
  are already bundled in dist/ and the isolated-bundle test exercises that case.
- Loopback server: GET / returned HTML; POST /optimize returned 200 and T07 for
  G001. The temporary server was stopped. No AWS invocation or deployment ran.
- The loopback browser showed the T07 shadow change. Cancel preserved T07
  and Apply selected T02. The server emitted 31 and 64 matches and 40 moves.
- The standalone test checked 100 exported guest rows and Dadi’s change
  from T07 (Needs review) to T02 (Optimized). Direct file viewing was blocked
  by browser policy, so device-specific offline rendering remains unverified.
