export const record = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const label = (value, max) =>
  typeof value === "string" && value.length <= max && !!value.trim();

export function validGuests(guests) {
  if (!Array.isArray(guests) || guests.length > 500) return false;
  const ids = new Set(guests.map(g => g?.id));
  return ids.size === guests.length && guests.every(g =>
    record(g) && typeof g.id === "string" && /^G\d{3}$/.test(g.id) &&
    ["sun", "shade", "any"].includes(g.sunPreference) &&
    typeof g.needsAccessibleSeat === "boolean" &&
    Array.isArray(g.keepApartFrom) && g.keepApartFrom.length <= 120 &&
    g.keepApartFrom.every(id => ids.has(id) && id !== g.id)
  );
}

// Drafts and guest additions can have unassigned seats.
export function validReferences(plan, guests, tables) {
  const ids = new Set(guests.map(g => g.id));
  const seats = new Set(tables.map(t => t.id));
  return record(plan) && Object.entries(plan).every(([id, seat]) =>
    ids.has(id) && seats.has(seat));
}
