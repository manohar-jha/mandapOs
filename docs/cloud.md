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

Initial baseline: 11/11 tests passed after a clean npm ci (zero audit findings).
First milestone: 18/18 tests passed. Tests cover byte-identical repeated builds,
GET and POST from a temporary directory without node_modules, JSON Powertools
EMF and logger output without guest IDs/names/family names, all cities/date
changes, actual 2D fallback rendering with a fake canvas, and scoring parity with
the current app adapter. This is local execution, not evidence of deployed AWS
behavior or a visual browser inspection.

The original demo still gives T07 60 minutes at 11:00 and zero at 12:30. The
proposal moves Dadi from T07 to T02, moves 40 guests, improves matches 31/64 to
64/64, and preserves all five accessible assignments.
