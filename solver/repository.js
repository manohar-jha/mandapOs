import { getVenue, solarSettings } from "../shared/wedding.js";
import { label, record, validGuests, validReferences } from "./validation.js";

export class StorageError extends Error {
  constructor(status) {
    super("Wedding request failed");
    this.status = status;
  }
}

function check(valid) {
  if (!valid) throw new StorageError(400);
}

function checkId(id) {
  check(typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id));
}

function validate(w) {
  check(record(w));
  checkId(w.id);
  const { id, coupleNames, date, city, startMin, venueId = "courtyard",
    guests, assignments, version } = w;
  check(label(coupleNames, 60) && typeof city === "string" &&
    Number.isInteger(startMin) && startMin >= 0 && startMin < 1440 &&
    Number.isSafeInteger(version) && version >= 0 && version < Number.MAX_SAFE_INTEGER);
  try {
    solarSettings({ date, city, venueId });
  } catch {
    throw new StorageError(400);
  }
  const { tables } = getVenue(venueId);
  check(validGuests(guests) && guests.length <= tables.reduce((n,t) => n + t.capacity, 0) && validReferences(assignments, guests, tables));
  const data = { id, coupleNames, date, city, startMin, venueId, guests, assignments, version };
  check(Object.keys(w).every(key => Object.hasOwn(data, key)));
  for (const g of guests) {
    check(label(g.name, 55) && label(g.familyId, 40) && Object.keys(g).length === 6);
    const seat = assignments[g.id];
    if (seat) check(!g.keepApartFrom.some(other => assignments[other] === seat));
  }
  const accessible = g => g.needsAccessibleSeat;
  check(guests.filter(accessible).length <= tables.reduce((n, t) => n + t.accessibleSeats, 0));
  for (const t of tables) {
    const group = guests.filter(g => assignments[g.id] === t.id);
    check(group.length <= t.capacity && group.filter(accessible).length <= t.accessibleSeats);
  }
  return data;
}

// Adapters perform the version comparison and replacement in one operation.
export function repository({ read, write }) {
  return {
    async get(id) {
      checkId(id);
      const data = await read(id);
      if (!data) throw new StorageError(404);
      return data;
    },
    async put(input) {
      const data = validate(input);
      const version = data.version + 1;
      await write({ ...data, version }, data.version);
      return { id: data.id, version };
    },
  };
}
