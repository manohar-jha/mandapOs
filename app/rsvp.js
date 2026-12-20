import { tables as standard } from "../shared/wedding.js";

const party = [
  ["Kavita", "sun", true],
  ["Rajiv", "sun", false],
  ["Aditi", "shade", false],
  ["Rohan", "any", false],
  ["Tara", "any", false],
];

// Generate a separate party without changing the current wedding.
export function lateFamily(guests, tables = standard) {
  const free = tables.reduce((n, t) => n + t.capacity, 0) - guests.length;
  if (free < party.length)
    return { error: `The family needs five seats. Only ${free} remain in this venue.` };
  const accessible = tables.reduce((n, t) => n + t.accessibleSeats, 0);
  if (guests.filter(g => g.needsAccessibleSeat).length >= accessible)
    return { error: "The family needs one accessible seat. All designated seats are already requested." };

  const families = new Set(guests.map(g => g.familyId.trim().toLowerCase()));
  const ids = new Set(guests.map(g => g.id));
  let familyId = "Iyer", number = 1, cursor = 1;
  while (families.has(familyId.toLowerCase())) familyId = "Iyer " + ++number;
  const arrivals = party.map(([first, sunPreference, needsAccessibleSeat]) => {
    let id;
    do { id = "G" + String(cursor++).padStart(3, "0"); } while (ids.has(id));
    return {
      id, name: first + " " + familyId, familyId, sunPreference,
      needsAccessibleSeat, keepApartFrom: [],
    };
  });
  return { arrivals };
}

export function completePlan(guests, next, tables = standard) {
  if (!next || Object.keys(next).length !== guests.length) return false;
  const occupancy = new Map(tables.map(t => [t.id, { ...t }]));
  for (const g of guests) {
    const table = occupancy.get(next[g.id]);
    if (!table || --table.capacity < 0) return false;
    if (g.needsAccessibleSeat && --table.accessibleSeats < 0) return false;
    if (g.keepApartFrom.some(id => next[id] === table.id)) return false;
  }
  return true;
}
