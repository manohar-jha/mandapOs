# Grand Courtyard performance

Run `npm ci`, `npm test`, then `node solver/benchmark-large.js` from the repository root.

Each case starts from a Balanced plan at 11 AM and uses the 12:30 PM sunlight forecast. The fixture repeats the fictional Delhi wedding with distinct guest IDs, families and separation rules. All four modes use the same initial seats for each size. Each mode gets one warm-up and ten timed runs. Each run checks deterministic assignments, seating capacity, designated accessible seats and guest separation.

Local solver times in milliseconds on Windows x64, Node 24.16.0. Measurements exclude rendering, forecast preparation, network, storage and AWS startup.

| Guests | Mode | Median | Slowest |
| ---: | --- | ---: | ---: |
| 400 | Balanced | 411.6 | 434.3 |
| 400 | Minimum disruption | 397.3 | 416.9 |
| 400 | Maximum comfort | 416.4 | 438.2 |
| 400 | Family first | 395.2 | 426.4 |
| 500 | Balanced | 562.9 | 576.8 |
| 500 | Minimum disruption | 576.2 | 587.9 |
| 500 | Maximum comfort | 565.2 | 580.5 |
| 500 | Family first | 553.8 | 607.3 |

For venues above 12 tables, the solver scores feasible starting plans before refining the best one. It splits the table pairs across three passes and visits each pair once. This bounds the search but can miss feasible arrangements or better swaps. Venue capacity is an upper bound. Conflicting accessibility or separation requirements can prevent a complete plan.

In a local Chrome run, the 400-person Balanced review improved light matches from 107/256 to 256/256. Adding the five-person RSVP moved two existing guests. The browser saved and reopened the 405-person plan. A separate 500-row CSV filled the venue, and the planner rejected a further five arrivals. The local server ran the bundled handler. Live AWS performance and concurrent traffic are outside these measurements.
