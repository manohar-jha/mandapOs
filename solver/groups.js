// Each pass compares only the two tables affected by an exchange.
// Weights are [light match, preferred minute, unchanged seat, family pair,
// complete multi-person family]. Physical constraints are never scored.
const weights = {
  balanced: [10000, 0.25, 60, 1, 120],
  maximumComfort: [1000000, 1000, 6, 1, 5],
  minimumDisruption: [10000, 0.25, 500, 2, 20],
  familyFirst: [200, 1, 25, 8, 2000],
};

export function validMode(mode) {
  return mode === undefined || (typeof mode === "string" && Object.hasOwn(weights, mode));
}

function groups(people) {
  const result = new Map();
  for (const g of people) {
    const key = g.familyId ?? g;
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(g);
  }
  return result;
}

export function refine(seats, guests, old, light, mode) {
  const families = groups(guests);
  const [match, minute, stay, pair, complete] = weights[mode ?? "balanced"];
  const compatible = mode === undefined;
  const apart = new Map(guests.map(g => [g.id, new Set(g.keepApartFrom)]));
  for (const g of guests)
    for (const id of g.keepApartFrom) apart.get(id).add(g.id);

  const utility = new Map(guests.map(g => [g, Object.fromEntries(seats.map(t => {
    const sun = light[t.id], wantsSun = g.sunPreference === "sun";
    const exposure = wantsSun ? sun : 60 - sun;
    const comfort = (sun >= 30) === wantsSun ? match : 0;
    const stability = old[g.id] === t.id ? stay : 0;
    return [t.id, stability + (g.sunPreference === "any" ? 0 : comfort + minute * exposure)];
  }))]));

  function score(table, people) {
    if (people.length > table.capacity) return -Infinity;
    let access = 0, value = 0;
    for (let i = 0; i < people.length; i++) {
      const g = people[i];
      if (g.needsAccessibleSeat && ++access > table.accessibleSeats) return -Infinity;
      value += utility.get(g)[table.id];
      const exclusions = apart.get(g.id);
      let relatives = 1;
      for (let j = 0; j < i; j++) {
        if (exclusions.size && exclusions.has(people[j].id)) return -Infinity;
        if (g.familyId != null && g.familyId === people[j].familyId) {
          relatives++;
          value += pair;
        }
      }
      if (relatives > 1 && relatives === families.get(g.familyId).length)
        value += complete;
    }
    return value;
  }

  // One seed retains comfortable seats and repairs individual gaps, largest
  // families first. The other packs whole families, constrained groups first.
  function seed(stable) {
    const plan = seats.map(t => ({ ...t, group: [] }));
    const pending = [];
    for (const g of guests) {
      const t = stable && plan.find(t => t.id === old[g.id]);
      if (t && (g.sunPreference === "any" || (light[t.id] >= 30) === (g.sunPreference === "sun"))
          && Number.isFinite(score(t, [...t.group, g]))) t.group.push(g);
      else pending.push(g);
    }
    function place(block) {
      let best, gain = -Infinity;
      for (const t of plan) {
        const delta = score(t, t.group.concat(block)) - score(t, t.group);
        if (delta > gain) { best = t; gain = delta; }
      }
      if (best) best.group.push(...block);
      return !!best;
    }
    const priority = block => stable && mode === "balanced" ? block.length : block.reduce((n, g) =>
      n + 1000 * Number(g.needsAccessibleSeat) + g.keepApartFrom.length + 1, 0);
    for (const block of [...groups(pending).values()].sort((a,b) => priority(b) - priority(a))) {
      if (stable || !place(block))
        for (const g of block) if (!place([g])) return null;
    }
    return plan;
  }

  function options(t) {
    const movable = compatible ? t.group.filter(g => old[g.id] !== t.id) : t.group;
    const blocks = [...groups(movable).values()].filter(block => block.length > 1);
    return [[], ...movable.map(g => [g]), ...blocks].map(out => ({
      out, kept: t.group.filter(g => !out.includes(g)),
    }));
  }

  const large = seats.length > 12;
  function total(plan) {
    return plan.reduce((sum,t) => sum + score(t,t.group), 0);
  }
  function improve(plan) {
    for (let pass = 0; pass < (large ? 3 : 6); pass++) {
      let changed = false;
      for (let i = 0; i < plan.length; i++) {
        for (let j = i + 1; j < plan.length; j++) {
          const b = plan[j];
          // Rotate neighbourhoods for larger venues to bound pair search.
          if (large && (i + j) % 3 !== pass) continue;
          const a = plan[i], left = options(a), right = options(b);
          let best = score(a, a.group) + score(b, b.group), swap;
          for (const p of left) for (const q of right) {
            if (!p.out.length && !q.out.length) continue;
            if (p.kept.length + q.out.length > a.capacity ||
                q.kept.length + p.out.length > b.capacity) continue;
            const x = p.kept.concat(q.out), y = q.kept.concat(p.out);
            const value = score(a, x) + score(b, y);
            if (value > best) { best = value; swap = [x, y]; }
          }
          if (swap) {
            [a.group, b.group] = swap;
            changed = true;
          }
        }
      }
      if (!large && !changed) break;
    }
    return total(plan);
  }

  let best = seats, value = large ? total(seats) : improve(seats);
  if (!compatible) {
    const current = seats.map(t => ({ ...t, group: guests.filter(g => old[g.id] === t.id) }));
    const valid = guests.every(g => old[g.id]) &&
      current.every(t => Number.isFinite(score(t, t.group)));
    for (const plan of [seed(true), seed(false), valid && current]) {
      if (!plan) continue;
      const candidate = large ? total(plan) : improve(plan);
      if (candidate > value) { best = plan; value = candidate; }
    }
  }
  if (large) improve(best);
  return best;
}
