import { tables as standard } from "../shared/wedding.js";
import { solve } from "../solver/engine.js";
export function measure(guests, assign, light, tables = standard) {
  const families = new Map(),
    occupancy = {},
    access = {};
  let sun = 0,
    shade = 0,
    sunny = 0,
    shady = 0,
    seated = 0,
    requests = 0;
  for (const g of guests) {
    const id = assign[g.id];
    if (!families.has(g.familyId)) families.set(g.familyId, []);
    families.get(g.familyId).push(id);
    if (g.needsAccessibleSeat) requests++;
    if (g.sunPreference === "sun") {
      sun++;
      if (light[id] >= 30) sunny++;
    }
    if (g.sunPreference === "shade") {
      shade++;
      if (light[id] < 30) shady++;
    }
    if (!id) continue;
    seated++;
    occupancy[id] = (occupancy[id] || 0) + 1;
    if (g.needsAccessibleSeat) access[id] = (access[id] || 0) + 1;
  }
  const groups = [...families.values()].filter((a) => a.length > 1);
  const together = groups.filter((a) => a[0] && new Set(a).size === 1).length;
  const matched = tables.reduce(
    (s, t) => s + Math.min(access[t.id] || 0, t.accessibleSeats),
    0,
  );
  return {
    met: sunny + shady,
    total: sun + shade,
    sunny,
    shady,
    sun,
    shade,
    requests,
    matched,
    together,
    groups: groups.length,
    occupancy,
    seated,
  };
}
const pct = (a, b) => (b ? Math.round((a * 100) / b) : 0);
export function dashboard({ tables = standard, guests, assign, light, last, clock, esc, mode, modeLabel }) {
  if (!guests.length)
    return '<div class="card blank"><h2>Start with your guest list</h2><p>Add guests and light preferences to compare seating plans.</p><button data-page="guests">Go to guests →</button></div>';
  const result =
    last ||
    solve({
      mode,
      guests,
      tables,
      sunMinutesByTable: light,
      previousAssignments: assign,
    });
  const blocked = result.warnings?.[0];
  const before = last?.before || assign,
    after = blocked ? assign : result.assignments;
  const a = measure(last?.beforeGuests ?? guests, before, light, tables),
    b = measure(guests, after, light, tables);
  const moved = guests.filter(
    (g) => before[g.id] && before[g.id] !== after[g.id],
  );
  const delta = b.met - a.met;
  const state = last ? "Applied" : blocked ? "Current" : "Preview";
  const indicator = (n, total) => (total ? pct(n, total) + "%" : "—");
  function bars(title, field, total) {
    return (
      '<div class="pair"><b>' +
      title +
      "</b>" +
      [a, b]
        .map(
          (m, i) =>
            "<div><span>" +
            (i ? state : "Before") +
            '</span><div class="track"><i style="width:' +
            pct(m[field], m[total]) +
            '%"></i></div><strong>' +
            m[field] +
            " / " +
            m[total] +
            "</strong></div>",
        )
        .join("") +
      "</div>"
    );
  }
  return `<div class="row impact-head"><div><h2>Seating impact</h2><p><b class="strategy">${esc(modeLabel)}</b> · ${last ? "Last applied change" : blocked ? "Current assignments" : "Proposed changes · No seats changed"} · ${clock} IST · 60-minute forecast</p></div><div class="actions"><button id="printImpact">Print report</button>${last ? '<button id="inspect">View changes</button>' : ""}</div></div>
 ${blocked ? '<p role="alert">' + esc(blocked) + "</p>" : ""}
 <div class="metrics">
 <section class="score"><div class="dial" style="--value:${pct(b.met, b.total)}%"><b>${indicator(b.met, b.total)}</b></div><div><span>Light preferences met</span><strong>${b.met} of ${b.total}</strong><small>${delta > 0 ? "+" : ""}${delta} matches vs. before</small></div></section>
 <section class="card"><span>Guests changing tables</span><strong>${moved.length}</strong><small>${a.seated - moved.length} stay · ${b.seated - a.seated} newly seated</small></section>
 <section class="card"><span>Accessible seats matched</span><strong>${b.matched} / ${b.requests}</strong><small>Designated seats only</small></section>
 <section class="card"><span>Families together</span><strong>${b.together} / ${b.groups}</strong><small>Groups of two or more</small></section></div>
 <div class="data-grid"><section class="card"><h2>Who benefits?</h2>
 ${bars("Prefers sunlight", "sunny", "sun")}${bars("Prefers shade", "shady", "shade")}${bars("Accessible seating", "matched", "requests")}${bars("Families at one table", "together", "groups")}
 <p>Sunlight means at least 30 minutes of estimated direct sun. Guests with no light preference are excluded from the light score.</p></section>
 <section class="card"><h2>Light by table</h2><p>${state} · ${b.seated} of ${guests.length} guests seated. Select a table to see its location.</p><div class="tiles">${tables.map((t) => `<button data-locate="${t.id}" style="--sun:${light[t.id] / 60}"><span>${t.id}</span><b>${light[t.id]} min</b><small>${b.occupancy[t.id] || 0}/${t.capacity} seats</small></button>`).join("")}</div></section></div>
 <section class="card moves"><div class="row"><h2>Guest changes</h2><input type="search" id="seek" placeholder="Find a guest" aria-label="Filter changes by guest"></div><div class="moveList">${
   guests
     .filter((g) => after[g.id] && after[g.id] !== before[g.id])
     .map(
       (g) =>
         `<div class="reason"><b>${esc(g.name)}</b><span>${esc(result.reasonsByGuestId?.[g.id] || "")}</span></div>`,
     )
     .join("") || "<p>No changes to show.</p>"
 }</div></section>`;
}
