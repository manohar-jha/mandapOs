# MandapOS backend handoff

## Choosing a seating proposal

Keep the current review and Apply steps. Pass the optional top-level `mode` to
both `POST /optimize` and the offline `solve(input)`. Use the same mode for the
Impact preview. A mode is a request option and does not change the wedding schema.
Omitting it keeps the original initial seating and refines only guests the existing
solver proposes moving or newly seating. This keeps every previously retained seat
fixed during refinement. Existing callers do not need to change.

For example, reuse the anonymous payload already built by the planner.

```js
const response = await fetch("/optimize", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ...payload, mode: "balanced" }),
});
const proposal = await response.json();
if (response.ok && !proposal.warnings.length) {
  // Render the proposal for review. Keep the current assignments until Apply.
}
```

The payload still includes `guests`, `tables`, `sunMinutesByTable` and optional
`previousAssignments`. Use stable anonymous family IDs. The response contains
`assignments`, `movedGuestIds`, `reasonsByGuestId` and `warnings`. HTTP responses
also include Powertools metrics for solver runs. New seats have reasons and do
not count as moves. Render reasons as plain text. Malformed JSON returns 400.
An unknown mode or infeasible solve returns 422 with warnings. Keep the current
plan on every failure. No solver call persists a plan.

## Delhi benchmark

The test uses the original 11 AM seating from commit `953a16f` for every run,
with exactly the same 100 guests, 12 tables and 12:30 PM forecast. The script
checks that today's default 11 AM seating is identical. At 12:30 PM the original
seats meet 31 of 64 light requests. Every proposal below seats 100, matches
5 of 5 accessible requests and moves Dadi from T07 to T02.

| Mode | Light / 64 | Whole families / 20 | Moved | Preferred minutes | Median ms | Max ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 64 | 5 | 40 | 3774 | 17.7 | 27.1 |
| Omitted | 64 | 6 | 40 | 3774 | 15.1 | 33.0 |
| balanced | 64 | 7 | 37 | 3744 | 97.7 | 126.2 |
| minimumDisruption | 64 | 4 | 33 | 3704 | 145.6 | 172.4 |
| maximumComfort | 64 | 5 | 52 | 3828 | 127.6 | 198.6 |
| familyFirst | 62 | 20 | 65 | 3642 | 114.0 | 136.6 |

**Use balanced for a general-purpose mode selector.** It saves three moves
and reunites two additional families versus the original, at a cost of 30
preferred minutes across 64 guests. Minimum disruption reaches the lower
bound for this fixture if all preferences must match. Each of the 33 mismatched
guests needs a different table. Family first trades two matches for all families
together. Maximum comfort gains 54 preferred minutes and costs 12 extra moves.

The Impact module counts a multi-person family only when every member shares
one table. Sun requires at least 30 minutes and shade requires less than 30.
Preferred minutes sum sun for sun seekers and 60 minus sun for shade seekers.
Guests with no preference contribute zero. The timing covers the solver only,
with one warm-up and 11 timed calls per case on Windows x64, Node 24.18.0.
Each timed call must reproduce its warm-up assignments. A second run returned
identical seating metrics and a 95.5 ms balanced median. Local timings vary.

Reproduce from the repository root in PowerShell with Git history available.

```powershell
npm ci
npm test
$base = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid()))
git show 953a16f:solver/engine.js | Set-Content -Encoding utf8 (Join-Path $base engine.js)
git show 953a16f:solver/validation.js | Set-Content -Encoding utf8 (Join-Path $base validation.js)
'{"type":"module"}' | Set-Content -Encoding ascii (Join-Path $base package.json)
node solver/benchmark.js (Join-Path $base engine.js)
```

## Search and limits

After the existing constrained placement and pair swaps, explicit modes compare
that plan with a stable repair, a whole-family placement and the previous plan
when complete and feasible. A stable repair holds comfortable seats while filling
gaps. Whole-family placement splits blocks when they cannot fit. Up to six
additional passes per candidate try moves and exchanges of individuals and
same-table family groups. Both affected tables must satisfy capacity, accessible
seat quotas and separation in either direction.

The weights in `solver/groups.js` score matches, preferred minutes, unchanged
seats, family pairs and complete families. They guide a bounded heuristic.
The original placement can still fail on a feasible arrangement, and the search
does not prove a global optimum. The measured 33-move lower bound applies only
to the fixture when requiring 64 matches.

## Storage and deployment

Use Node 22.13+ or 24. Run `npm start` for the loopback SQLite demo. Fictional
records live in `~/.mandapos/weddings.sqlite`. A draft can start unseated.

```http
PUT /weddings/demo
Content-Type: application/json

{"id":"demo","coupleNames":"A & B","date":"2026-12-20","city":"Delhi","startMin":660,"venueId":"courtyard","guests":[],"assignments":{},"version":0}
```

A new record returns 200 with `{"id":"demo","version":1}`. GET the same path to
load it. Send the returned version on the next PUT. Stale writes return 409.
Keep edits in a browser copy before loading a newer version. Missing records
and foreign reads return 404. A foreign overwrite fails the conditional PUT.

The separate SAM storage function requires `WEDDINGS_TABLE`, a string hash key
`id`, table-scoped GetItem and PutItem, and a JWT authorizer for GET and PUT
on `/weddings/{id}`. Use only the verified issuer and subject from API Gateway.
Missing claims return 401 when storage is configured. The public function
without the table returns 404. Reads are consistent. Creates require a missing
key. Updates require both matching owner and version in one conditional write.

The current build loads the runtime DynamoDB SDK only in the storage function.
The following standalone check uses SDK 3.1194.0 and intercepts command dispatch
inside the test process. It checks the source and bundled handlers without
credentials or AWS network calls. Run after building in a fresh PowerShell session.

```powershell
$sdk = Join-Path $env:TEMP ([guid]::NewGuid())
npm install --prefix $sdk --ignore-scripts --no-save --no-package-lock @aws-sdk/client-dynamodb@3.1194.0
$env:NODE_PATH = Join-Path $sdk node_modules
node solver/check-sdk.js
```

Person 3 should confirm the runtime version or coordinate pinning and bundling
the SDK with a static import. Confirm issuer, audience, access-token scopes,
exact CORS origin and preflight before enabling private storage. Live verification
requires an approved endpoint and authenticated test users. Repeat the create,
read, competing updates, stale retry, missing record and cross-owner checks
using fictional records. Never include tokens or guest details in logs.
