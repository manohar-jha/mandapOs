import { solve } from "../solver/engine.js";
import { measure } from "./impact.js";
import { completePlan } from "./rsvp.js";

// Each candidate starts from the same seats, even when a previous plan was applied.
export function scorePlan(input, seats) {
  const { guests, previousAssignments: before = {}, sunMinutesByTable: light } = input;
  const stats = measure(guests, seats, light, input.tables);
  let moved = 0, minutes = 0, preferences = 0;
  for (const g of guests) {
    const id = seats[g.id];
    if (!id) continue;
    if (before[g.id] && before[g.id] !== id) moved++;
    if (g.sunPreference === "any") continue;
    preferences++;
    minutes += g.sunPreference === "sun" ? light[id] : 60 - light[id];
  }
  return { ...stats, moved, average: preferences ? Math.round(minutes * 10 / preferences) / 10 : null };
}

export function candidate(input, mode) {
  const result = solve({ ...input, mode });
  if (result.warnings?.length || !completePlan(input.guests, result.assignments, input.tables))
    return { mode, error: result.warnings?.[0] || "No complete seating plan found." };
  return { mode, result, stats: scorePlan(input, result.assignments) };
}

const columns = [
  ["met", "Light matches", "total"],
  ["average", "Avg. minutes", null],
  ["moved", "Guests moved", null],
  ["together", "Families together", "groups"],
  ["matched", "Accessible seats", "requests"],
];

export function renderComparison(input, options, esc) {
  const current = scorePlan(input, input.previousAssignments);
  const valid = options.filter(o => o.stats);
  const best = {};
  for (const [field] of columns) {
    const values = valid.map(o => o.stats[field]);
    if (new Set(values).size > 1)
      best[field] = field === "moved" ? Math.min(...values) : Math.max(...values);
  }
  function cells(stats, baseline = false) {
    return columns.map(([field, label, denominator]) => {
      const value = stats[field];
      const high = !baseline && value === best[field];
      const total = denominator ? stats[denominator] : field === "average" ? 60 : current.seated;
      const display = value == null || (denominator && !total) ? "—" : denominator
        ? value + ' <small>/ ' + total + "</small>"
        : field === "average" ? value.toFixed(1) : value;
      const width = total && value ? (100 * value / total).toFixed(1) : 0;
      return `<div class="compareMetric${high ? " leading" : ""}" data-field="${field}">
        <span>${label}</span><b>${display}${high ? '<i role="img" aria-label="Best among these modes" title="Best among these modes">★</i>' : ""}</b>
        ${baseline || !total ? "" : `<div class="compareTrack"><div style="width:${width}%"></div></div>`}
      </div>`;
    }).join("");
  }
  const rows = options.map(({ mode, label, stats, error, selected, icon }) => {
    const title = `<div class="compareName">${icon}<div><b>${esc(label)}</b>${selected ? "<small>Selected mode</small>" : ""}</div></div>`;
    return `<section class="compareRow${selected ? " selectedMode" : ""}" data-mode="${mode}">
      ${title}${error ? `<p class="compareError">${esc(error)}</p>` : cells(stats) +
        `<button data-review="${mode}" aria-label="Review ${esc(label)} plan">Review →</button>`}
    </section>`;
  }).join("");
  const note = !valid.length ? "Review the constraints before applying a plan."
    : Object.keys(best).length ? "★ Best result among the four modes, including ties. Fewer moves are better."
    : "The available modes score equally on these measures. Individual table assignments may differ.";
  return `<div class="compareRow compareLabels" aria-hidden="true"><b>Seating plan</b>
      ${columns.map(([, label]) => "<b>" + label + "</b>").join("")}</div>
    <section class="compareRow baseline">
      <div class="compareName"><div><b>Current seats</b><small>${current.seated} of ${input.guests.length} seated</small></div></div>
      ${cells(current, true)}
    </section>
    ${rows}
    <p class="compareKey">${note}</p>
    <p class="compareNote">Average minutes count preferred sun or shade over the next hour for seated guests with a light preference. New seats don’t count as moves. Review a plan before applying it.</p>`;
}
