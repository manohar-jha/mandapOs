# MandapOS — Winter Hacks

A baraat arrives 90 minutes late. The courtyard is the same, but the winter sun has moved. Dadi’s table will now spend the next hour in shade. How can a planner help her without redoing the entire seating chart?

MandapOS shows the venue in 3D, estimates direct sunlight for each table and proposes a revised plan. The planner can inspect every move before accepting it. The solver checks capacity, designated accessible seats and guest separation rules while rewarding family proximity, preferred light and fewer changes.

In our fictional Delhi wedding, the delayed start leaves 31 of 64 light preferences satisfied. Balanced moves 37 of 100 guests, matches all 64 preferences and preserves five accessible seat assignments. Dadi moves from Table 07 to Table 02. Planners can also prioritize fewer moves, more time in preferred light or keeping families together. Family first seats all 20 families together and matches 62 light preferences.

Planners can also create a wedding, preview a guest CSV, validate exclusions and keep a browser copy. Custom dates and cities update the rendered sun and light estimates together. The Impact view compares preferences, accessible seating, guest movements and family groups. Planners can inspect individual changes, print the comparison and reopen a locally saved wedding.

The [live planner](https://9m3g5byc8e.execute-api.ap-south-1.amazonaws.com/) runs on API Gateway and AWS Lambda in Mumbai. Cognito handles sign-in for private storage. A separate Lambda checks ownership and saves versioned records to DynamoDB. Powertools publishes solver metrics to CloudWatch. See the [AWS architecture](docs/aws-architecture.svg).

The model estimates clear-sky sunlight from building geometry. It does not predict warmth. The solver uses a heuristic and makes no guarantee of a globally optimal plan.

**AI disclosure** — OpenAI ChatGPT and Codex assisted with ideation, coding, tests, documentation and demo preparation. The README lists third-party tools and licenses.
