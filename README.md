# MandapOS

**Sunlight-aware seating for winter weddings in India.** See how a delay changes the light at each table, compare seating plans and review every guest move before applying it.

[**Open the live planner**](https://9m3g5byc8e.execute-api.ap-south-1.amazonaws.com/) · [**Watch the 2:55 demo on YouTube**](https://www.youtube.com/watch?v=wZjt8jgVMSI) · [Try the delay](#try-the-90-minute-delay) · [AWS architecture](#aws-architecture) · [Run locally](#run-locally)

[![MandapOS showing Rose Courtyard at 11 AM, four seating priorities and the sunlight forecast for Table 07](docs/venue.jpg)](https://9m3g5byc8e.execute-api.ap-south-1.amazonaws.com/)

## Try a 400-guest wedding

Open **Weddings → Create wedding → Try Grand Courtyard with 400 sample guests**. Save any current edits first. This opens a separate fictional Delhi wedding with 80 family groups. Apply **Delay 90 min**, compare the four modes, review a proposal, then try **Last-minute RSVP**.

For your own fictional list, choose **Grand Courtyard** in the creation form before importing the CSV. Its 50 tables seat ten each, with 40 designated accessible places included in the 500 seats. Keep five seats and one accessible place free to try the RSVP scenario. Rose Courtyard and the guided tour retain their original layout.

Run `node solver/benchmark-large.js` for the [400 and 500 guest benchmark](docs/large-weddings.md).

## Take the guided tour

Select **Guided tour** beside the wedding status. Explore a table, delay the baraat, compare four plans at step 6, choose a priority at step 7 and watch seat changes at step 8. Seat five late arrivals and compare the results at 12:30 PM. The ten-step tour runs locally on a separate sample. Skip, restart or finish without changing your wedding or saving any tour data.

## Try the 90-minute delay

The baraat is late. At 11 AM, Dadi's table gets a full hour of winter sun. At 12:30 PM, the same table spends the next hour in shade. What can the planner change before guests sit down?

1. Open the [sample wedding](https://9m3g5byc8e.execute-api.ap-south-1.amazonaws.com/) and select **Table 07**. No sign-in is required.
2. Choose **Delay 90 min**. The forecast changes from 60 minutes of direct sun to zero. Everyone keeps their original seat.
3. Open **Impact** and switch between priorities. Compare light preferences, accessible seats, whole families and guests changing tables.
4. Choose **Balanced → Optimize seating**. Review Dadi's move to Table 02. **Cancel** keeps the original plan. **Apply plan** accepts the proposal.

### What changes in the sample?

At the delayed start, only **31 of 64** guests with a light preference get their choice. Balanced matches all 64 and moves 37 people. Family first keeps all 20 families together, with two fewer light matches and 28 more moves than Balanced.

| Mode | Priority | Light matches | Families together | Guests moved |
| --- | --- | ---: | ---: | ---: |
| Balanced (default) | Weigh light, family groups and moves | 64/64 | 7/20 | 37 |
| Minimum disruption | Keep more guests at their tables | 64/64 | 4/20 | 33 |
| Maximum comfort | Increase minutes in preferred light | 64/64 | 5/20 | 52 |
| Family first | Seat whole families together | 62/64 | 20/20 | 65 |

Each row starts from the same 100 guests and 12 tables in a fictional Delhi courtyard on 20 December 2026. All four plans satisfy **5 of 5** designated accessible seat requests. A family counts as together when all members of a group of two or more share a table.

### Compare all four modes

Choose **Delay 90 min** and then **Compare modes**. Each plan starts from the same seats, guest list and forecast. Stars mark the best results where the modes differ, including ties. Average minutes measure time in each guest’s preferred sun or shade over the next hour. Newly seated guests are excluded from table changes.

The comparison runs locally. Choose **Review** to inspect a proposal. Online, the server checks the selected plan. **Cancel** returns to the comparison without changing seats or priorities. **Apply plan** selects the mode and returns to the venue.

### Watch guests change tables

After you apply a plan, open **Venue** to see the moves. The first route highlights a guest and their group. Each moving badge counts guests sharing a route. Green **+** markers show newly seated guests at their destination. The curves illustrate table changes, not walking paths. Use **Stop** or **Replay** below the map. With reduced motion enabled, the summary appears without animation.

## Try a last-minute RSVP

Choose a seating mode and select **Last-minute RSVP**. Preview five fictional Iyer family members, including one guest who needs an accessible seat. Check their tables, whether they sit together and how many existing guests would move. If you changed the start time too, the move count includes both changes since the last seating plan.

**Cancel** keeps the current guest list and seats. **Add 5 & apply** updates both. Save the wedding to reopen it later. The preview requires five free seats and at least one remaining accessible seat.

## Plan a wedding

- **Create** a wedding with a date, start time and city. Choose Rose Courtyard or Grand Courtyard in Delhi, Jaipur or Lucknow. All times are IST.
- **Import** the template from Guests. Use IDs such as `G001`, a preference of `sun`, `shade` or `any`, and `true` or `false` for accessible seating. Separate guest IDs in `keepApartFrom` with a pipe. Preview errors before replacing the guest list. Confirming an import clears old assignments.
- **Review** individual explanations in Impact, filter by guest and print the comparison. CSV export contains the current seating report. The priority selection lasts for the session.
- **Save** a browser copy on the same device and origin, or use private cloud storage. If a save conflicts with a newer version, keep a browser copy before reopening the server record.

### Account access

Guests can plan, compare, export and save in their current browser. Cloud storage uses a separate MandapOS account. Select **Weddings → Sign in** to access it. You can also start from **Save** or **Open**.

On deployments with self-registration enabled, select **Create account**, choose a username and verify your email in the Cognito window. Sign in with that username. **Forgot password?** uses your verified email. Keep passwords and verification codes in the Cognito window. Older deployments with invitation-only accounts show the guest option and sign-in only.

> Use fictional guests only. The public planner works without an account. Browser storage availability depends on device settings.

## AWS architecture

[![MandapOS in AWS Mumbai. A public API serves the planner and optimizer. Cognito protects a separate storage API whose Lambda checks ownership and writes to DynamoDB. Both functions log to CloudWatch.](docs/aws-architecture.svg)](docs/aws-architecture.svg)

| Request | How it works |
| --- | --- |
| Public planner | API Gateway routes `GET /` and `POST /optimize` to the planner Lambda. Optimization uses guest IDs, coded family groups, constraints, sunlight estimates and previous seats. Guest names stay out of the optimization request. |
| Sign-in | Amazon Cognito handles the authorization code flow with PKCE. The browser holds the access token in memory. Signing out clears the page session. |
| Private weddings | A separate HTTP API checks the JWT and `mandapos/weddings` scope for `GET /weddings/{id}` and `PUT /weddings/{id}`. Only the storage Lambda has table access. Conditional writes reject stale versions with HTTP 409. |
| Monitoring | CloudWatch receives Lambda logs. Powertools records solve time, guests moved, unresolved plans and light matches before and after optimization. Expand **Run metrics** in the review dialog. |

The live demo runs in **Mumbai (ap-south-1)**. AWS SAM and CloudFormation provision the APIs, functions, roles and encrypted on-demand DynamoDB table. A separate CloudFormation stack manages Cognito. S3 holds deployment artifacts.

[Deployment and cleanup](docs/cloud.md) · [SAM template](template.yaml) · [Cognito template](infra/identity.yaml) · [Backend benchmarks](docs/backend.md)

## Run locally

Use Node.js 24 or Node.js 22 (version 22.13 or later). No AWS credentials are required.

```sh
git clone https://github.com/manohar-jha/mandapOs.git
cd mandapOs
npm ci
npm test
npm start
```

Open [localhost on port 4173](http://127.0.0.1:4173/). The local server calls the bundled Lambda handler and uses SQLite for saves. Local metrics stay on your machine.

For an **offline demo**, run `npm run build` after installation and open `dist/index.html`. The browser runs the solver directly. A 2D map supports table selection when WebGL 2 is unavailable.

## How the estimates work

[SunCalc and the shared forecast](shared/wedding.js) provide the sun's position. For each of the next 60 minutes, the planner checks whether a ray from the table centre, 0.8 metres above ground, reaches the sun past five buildings. The [3D scene](venue/scene.js) shows the selected instant. Trees and decorations cast visual shadows only.

A sun preference needs at least 30 minutes of direct sunlight. Shade needs fewer than 30. Guests choosing **any** are excluded from the match rate. The model estimates clear-sky exposure and cannot predict temperature, clouds or physical access routes.

The [solver](solver/engine.js) checks capacity, designated accessible seating and guest separation. It evaluates [individual and family moves](solver/groups.js) using the selected priority. This heuristic can miss feasible plans and cannot guarantee the smallest number of moves.

## Credits

- [Three.js](https://github.com/mrdoob/three.js) for rendering and [esbuild](https://github.com/evanw/esbuild) for bundling, both MIT.
- [SunCalc](https://github.com/mourner/suncalc), BSD-2-Clause, for solar position.
- [Lucide](https://lucide.dev/license) icons, ISC and MIT. DM Sans and Cormorant Garamond via [Fontsource](https://fontsource.org/), SIL Open Font License.
- [Powertools for AWS Lambda](https://github.com/aws-powertools/powertools-lambda-typescript), MIT-0. Frontend license texts are embedded in the HTML credits template.
- The venue is built from procedural shapes. Guest names and the venue are fictional. The project builds on the [Winter Hacks seating challenge](https://www.wemakedevs.org/aws/winter).
- OpenAI ChatGPT and Codex assisted with ideation, implementation, testing, documentation and demo preparation. See [SUBMISSION.md](SUBMISSION.md) for a short write-up.
