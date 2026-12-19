# MandapOS

A wedding planner can test a delay before moving anyone. This demo uses one fictional Delhi courtyard on 20 December 2026, 12 tables, 120 seats and 100 sample guests.

[Watch the narrated impact demo](demo/MandapOS-Impact.mp4) · [Original captioned demo](demo/MandapOS-Demo.mp4)

The narrated walkthrough uses screenshots from the running planner and a synthetic English voice.

## Run it

After cloning, run `npm ci` and `npm run build`. Open `dist/index.html` to run the browser-only version. No sign-in, network or AWS account is needed. Choose **Save → Save in browser**, then **Open** on the same device and browser after a reload. Browser storage is origin-specific and may be unavailable for local files. Use fictional data only. CSV export is a seating report.

## Create a wedding

Choose Create wedding, enter names, date, city and start time, then import the CSV template from Guests. The current preset is Rose Courtyard. Guest IDs use G and three digits. Use sun, shade or any, true or false for accessible seating and pipe-separated IDs for separation. Previewing a file leaves the current plan intact. Confirming replaces the guest list and clears old seats. Save before switching weddings.

Delhi, Jaipur and Lucknow share one solar model for the 3D sun, 2D shading and the following hour’s estimates. The map shows the selected instant.

## Impact report

Delay the sample wedding by 90 minutes and select **Impact**. Preview compares the current and proposed seats at the same time without applying changes. After approval it compares the two plans from that run until you change inputs or reload. Search the change list by guest or print the report. A family counts as together if all members of a group of at least two share a table. Guests without a light preference are excluded from the light match rate.

## Storage

Local HTTP saves use SQLite. On a stale version, save a browser copy before loading the newer version. For the cloud site, private storage stays off by default. To enable sign-in, the deployment owner needs to set the public settings in `app/access.js` before building. Configure HTTPS authorizeUrl, tokenUrl, storageOrigin (no path), clientId and scope for a public authorization-code client with PKCE. Register the exact page URL without query or fragment, require the correct API audience, support token requests from the planner origin, and allow that exact origin on the storage API for authorized GET/PUT and preflight. Never embed secrets. The access token stays in memory and signing out clears this page’s session only. The popup flow was tested with a simulated provider. Live sign-in and DynamoDB require deployment validation. Use sample data only.

For the **AWS open-source demo**, use the local server. Install Node.js 22.13+ or 24, then run these commands from this directory.

```sh
npm ci
npm test
npm start
```

Open [the local planner](http://127.0.0.1:4173/). The server binds to loopback and calls the bundled Lambda handler directly. No AWS credentials or deployment are required. Once you build the project, `node server.js` works with Node alone. Run `npm run build` after editing source. Stop a local server with Ctrl+C before starting a second copy.

## Try a delay

1. On Venue, select Table 07. At 11 AM, Dadi Sharma has an estimated 60 minutes of sunlight.
2. Choose **Delay 90 min**. At 12:30 PM, Table 07 has zero minutes in the sun over the following hour. The plan still has the original assignments.
3. Choose **Optimize seating**. Review the moves. In the server version, expand **AWS Lambda Powertools · Run metrics**.
4. With Balanced selected, 37 guests move, including Dadi from Table 07 to 02. Light preference matches increase from 31 to 64 out of 64. All five accessible seat requests are satisfied.

## Compare seating priorities

Choose a mode under the wedding header, then open **Impact** to preview the trade-offs. Switch modes before applying to compare proposals against the same seating chart. **Optimize seating** opens a review. Only **Apply plan** changes seats. The selected mode applies to the current session and is not saved with the wedding.

| Mode | Priority | Light matches | Families together | Guests moved |
| --- | --- | ---: | ---: | ---: |
| Balanced (default) | Weigh light, family groups and moves | 64/64 | 7/20 | 37 |
| Minimum disruption | Keep more guests at their tables | 64/64 | 4/20 | 33 |
| Maximum comfort | Increase minutes in preferred light | 64/64 | 5/20 | 52 |
| Family first | Seat whole families together | 62/64 | 20/20 | 65 |

These results use the original sample after a 90-minute delay. The earlier demo video shows the previous 40-move plan. All four modes enforce capacity, accessibility and separation rules.
5. Cancel to keep the old plan or apply the proposal. Inspect Seating plan or export the current assignments. To test a shortage, request accessible seats for more than ten people.

Drag the model to rotate and tilt it. When zoomed in, drag to pan. Switch to a top view with the 3D view button. Without WebGL 2, a 2D canvas highlights sun and shade and still supports table selection.

## Work independently

| Owner | Files | Local verification |
| --- | --- | --- |
| App and integration | app/, build.js | Edit a guest, cancel and apply a proposal, inspect CSV |
| Venue and solar model | venue/, shared/wedding.js | Check shadows at 11 AM and 12:30 PM, orbit and reset |
| Solver and AWS | solver/, tests/, server.js, template.yaml | Run npm test and inspect server metrics |

The shared fixture creates stable guest and table IDs. The app sends anonymous family codes, seat requirements, exclusions, table data, one-hour light estimates and prior assignments to POST /optimize. The server returns assignments, movedGuestIds, warnings and the Powertools metrics envelope. A rejected request leaves the previous plan intact.

## How it works

The start time is in IST. SunCalc estimates solar altitude and azimuth at the selected city’s coordinates. Each table centre sits 0.8 m above the ground. At the midpoint of each of the next 60 minutes, the planner tests a ray from that centre toward the sun against five building prisms. Three.js draws the courtyard and shadows. Trees and decorations cast visual shadows but are excluded from the numerical estimate. Weather, clouds, temperature and actual access routes are outside the model.

The solver places constrained guests first and tests moves and pair swaps over up to eight passes. It enforces seat count, designated accessible seat count and pair exclusions. Its score rewards each preferred minute, keeping an existing table (+21) and each family pair together (+5). This heuristic can miss feasible assignments and does not guarantee minimum changes. A light match means at least 30 minutes for sun or under 30 for shade. Guests without a preference are excluded from the match percentage.

## AWS integration and limits

The local server uses [AWS Lambda Powertools for TypeScript](https://docs.aws.amazon.com/powertools/typescript/latest/features/metrics/) to generate structured logs and Embedded Metric Format records for duration, moves, failed plans and before/after matches. Metric values are also visible in the review dialog. The offline file runs the same solver directly in the browser, without Powertools. Local runs do not send metrics to CloudWatch.

The included AWS SAM template describes an HTTP API and Lambda serving both the UI and the solver. It has not been deployed or tested on AWS. With AWS SAM CLI installed, the optional commands are `npm run build`, `sam validate`, `sam build` and `sam deploy --guided`. Review the template first. Deployment creates public endpoints and can incur AWS charges, including custom metrics. Use fictional data only. Remove a demo stack with `sam delete` when finished.

## Credits

- [Three.js](https://github.com/mrdoob/three.js) for rendering and [esbuild](https://github.com/evanw/esbuild) for bundling, both MIT.
- [SunCalc](https://github.com/mourner/suncalc), BSD-2-Clause, for solar position.
- [Lucide](https://lucide.dev/license) icons, ISC and MIT. DM Sans and Cormorant Garamond via [Fontsource](https://fontsource.org/), SIL Open Font License.
- [Powertools for AWS Lambda](https://github.com/aws-powertools/powertools-lambda-typescript), MIT-0. Frontend license texts are embedded in the HTML credits template.
- The venue is built from procedural shapes. Guest names and the venue are fictional. The project builds on the [Winter Hacks seating challenge](https://www.wemakedevs.org/aws/winter).
- OpenAI ChatGPT and Codex assisted with ideation, implementation, testing, documentation and demo preparation. See SUBMISSION.md for a short write-up.
