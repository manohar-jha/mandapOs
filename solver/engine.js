// Small-venue heuristic. Enforce feasibility at each move, then improve by
// swapping seats until no tested pair can improve the objective.
export function solve({
  guests,
  tables,
  sunMinutesByTable: light,
  previousAssignments: old = {},
}) {
  const invalid = (message) => ({
    assignments: {},
    movedGuestIds: [],
    warnings: [message],
  });
  if (
    !Array.isArray(guests) ||
    guests.length > 120 ||
    !Array.isArray(tables) ||
    !tables.length ||
    tables.length > 12 ||
    new Set(guests.map((g) => g.id)).size !== guests.length ||
    new Set(tables.map((t) => t.id)).size !== tables.length ||
    guests.some(
      (g) =>
        !/^G\d{3}$/.test(g.id) ||
        !["sun", "shade", "any"].includes(g.sunPreference) ||
        !Array.isArray(g.keepApartFrom) ||
        g.keepApartFrom.length > 120,
    ) ||
    tables.some(
      (t) =>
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
    )
  )
    return invalid("Check guest IDs, table capacities and sunlight data.");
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
  for (const g of [...guests].sort((a, b) => priority(b) - priority(a))) {
    const t = seats
      .filter((t) => allowed(g, t))
      .sort(
        (a, b) => value(g, b) - value(g, a) || a.group.length - b.group.length,
      )[0];
    if (!t)
      return invalid(
        "Could not fit " +
          g.id +
          ". Review separation rules and accessible seats.",
      );
    t.group.push(g);
  }
  for (let pass = 0; pass < 8; pass++) {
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
  const assignments = Object.fromEntries(
    seats.flatMap((t) => t.group.map((g) => [g.id, t.id])),
  );
  return {
    assignments,
    movedGuestIds: guests
      .filter((g) => old[g.id] && old[g.id] !== assignments[g.id])
      .map((g) => g.id),
    warnings: [],
  };
}
