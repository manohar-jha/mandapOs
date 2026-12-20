// Seating heuristic. Enforce feasibility at each move, then improve by
// swapping seats until no tested pair can improve the objective.
import { record, validGuests, validReferences } from "./validation.js";
import { refine, validMode } from "./groups.js";

export function solve(input) {
  const { guests, tables, sunMinutesByTable: light, previousAssignments: old = {} } = input ?? {};
  let baseline = {};
  const invalid = (message) => ({
    assignments: baseline,
    movedGuestIds: [],
    warnings: [message],
  });
  if (
    !validGuests(guests) ||
    !record(light) ||
    !Array.isArray(tables) ||
    !tables.length ||
    tables.length > 50 ||
    new Set(tables.map((t) => t?.id)).size !== tables.length ||
    tables.some(
      (t) =>
        !record(t) ||
        typeof t.id !== "string" ||
        !/^T\d{2}$/.test(t.id) ||
        !Number.isInteger(t.capacity) ||
        t.capacity < 0 ||
        t.capacity > 10 ||
        !Number.isInteger(t.accessibleSeats) ||
        t.accessibleSeats < 0 ||
        t.accessibleSeats > t.capacity ||
        !Number.isFinite(light[t.id]) ||
        light[t.id] < 0 ||
        light[t.id] > 60,
    ) ||
    !validReferences(old, guests, tables)
  )
    return invalid("Check guest IDs, table capacities and sunlight data.");
  baseline = { ...old };
  if (!validMode(input.mode)) return invalid("Unknown optimization mode.");
  const shortage =
    guests.filter((g) => g.needsAccessibleSeat).length -
    tables.reduce((n, t) => n + t.accessibleSeats, 0);
  if (shortage > 0)
    return invalid(
      "Add " +
        shortage +
        " more accessible seat" +
        (shortage > 1 ? "s" : "") +
        " before optimizing.",
    );
  if (guests.length > tables.reduce((n, t) => n + t.capacity, 0))
    return invalid("Not enough seats. Add capacity before optimizing.");
  const seats = tables.map((t) => ({ ...t, group: [] }));
  const allowed = (g, t) =>
    !g ||
    (t.group.length < t.capacity &&
      (!g.needsAccessibleSeat ||
        t.group.filter((p) => p.needsAccessibleSeat).length <
          t.accessibleSeats) &&
      !t.group.some(
        (p) => p.keepApartFrom.includes(g.id) || g.keepApartFrom.includes(p.id),
      ));
  function value(g, t) {
    if (!g) return 0;
    let exposure =
      g.sunPreference === "any"
        ? 0
        : g.sunPreference === "sun"
          ? light[t.id]
          : 60 - light[t.id];
    return (
      exposure +
      (old[g.id] === t.id ? 21 : 0) +
      t.group.filter((p) => p.familyId === g.familyId).length * 5
    );
  }
  const priority = (g) =>
    Number(g.needsAccessibleSeat) * 1000 +
    g.keepApartFrom.length * 2 +
    Number(g.sunPreference !== "any");
  const large = seats.length > 12;
  for (const g of [...guests].sort((a, b) => priority(b) - priority(a))) {
    let t, best = -Infinity;
    for (const candidate of seats) {
      if (!allowed(g, candidate)) continue;
      const score = value(g, candidate);
      if (score > best || (score === best && candidate.group.length < t.group.length)) {
        best = score;
        t = candidate;
      }
    }
    if (!t)
      return invalid(
        "Could not fit " +
          g.id +
          ". Review separation rules and accessible seats.",
      );
    t.group.push(g);
  }
  // Large plans use the mode-specific group search directly.
  for (let pass = 0; !large && pass < 8; pass++) {
    let changed = false;
    for (let i = 0; i < seats.length; i++)
      for (let j = i + 1; j < seats.length; j++) {
        const a = seats[i],
          b = seats[j];
        let best = 0,
          swap;
        for (let u = a.group.length - 1; u >= -1; u--) {
          const p = u < 0 ? null : a.group.splice(u, 1)[0];
          for (let v = b.group.length - 1; v >= -1; v--) {
            const q = v < 0 ? null : b.group.splice(v, 1)[0];
            if ((p || q) && allowed(p, b) && allowed(q, a)) {
              const gain =
                value(p, b) + value(q, a) - value(p, a) - value(q, b);
              if (gain > best) {
                best = gain;
                swap = [p, q];
              }
            }
            if (q) b.group.splice(v, 0, q);
          }
          if (p) a.group.splice(u, 0, p);
        }
        if (swap) {
          const [p, q] = swap;
          if (p) a.group.splice(a.group.indexOf(p), 1);
          if (q) b.group.splice(b.group.indexOf(q), 1);
          if (p) b.group.push(p);
          if (q) a.group.push(q);
          changed = true;
        }
      }
    if (!changed) break;
  }
  const plan = large || input.mode !== undefined || Object.keys(old).length
    ? refine(seats, guests, old, light, input.mode ?? (large ? "balanced" : undefined)) : seats;
  const assignments = Object.fromEntries(
    plan.flatMap((t) => t.group.map((g) => [g.id, t.id])),
  );
  const reasonsByGuestId = {};
  for (const g of guests) {
    const from = old[g.id], to = assignments[g.id];
    if (from === to) continue;
    const delta = light[to] - light[from];
    const notes = [from
      ? `${from} to ${to}: ${light[from]} to ${light[to]} min of sun (${delta > 0 ? "+" : ""}${delta} min).`
      : `New seat at ${to} with ${light[to]} min of sun.`];
    if (g.needsAccessibleSeat) notes.push("Accessible seat reserved.");
    if (g.familyId != null) {
      const family = guests.filter(p => p.familyId === g.familyId);
      if (family.length > 1 && family.every(p => assignments[p.id] === to))
        notes.push(`All ${family.length} family members seated together.`);
    }
    const apart = guests.filter(p =>
      g.keepApartFrom.includes(p.id) || p.keepApartFrom.includes(g.id));
    if (apart.length) notes.push(`Seated apart from ${apart.map(p => p.id).join(", ")}.`);
    reasonsByGuestId[g.id] = notes.join(" ");
  }
  return {
    assignments,
    reasonsByGuestId,
    movedGuestIds: guests
      .filter((g) => old[g.id] && old[g.id] !== assignments[g.id])
      .map((g) => g.id),
    warnings: [],
  };
}
