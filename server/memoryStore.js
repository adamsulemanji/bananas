// Keeps rooms in memory, for local play and tests. dynamoStore.js is the same
// interface for AWS.
function createMemoryStore() {
  const seats = new Map(); // connection -> { pin, playerId }
  const rooms = new Map(); // pin -> { version, json }

  return {
    async getSeat(conn) {
      return seats.get(conn) ?? null;
    },
    async setSeat(conn, seat) {
      if (seat) seats.set(conn, seat);
      else seats.delete(conn);
    },
    async getRoom(pin) {
      const stored = rooms.get(pin);
      return stored ? { version: stored.version, room: JSON.parse(stored.json) } : null;
    },
    // False if the PIN is taken.
    async createRoom(room) {
      if (rooms.has(room.pin)) return false;
      rooms.set(room.pin, { version: 1, json: JSON.stringify(room) });
      return true;
    },
    // False if someone else saved since `version` was read. Empty rooms are deleted.
    async saveRoom(pin, room, version) {
      if (rooms.get(pin)?.version !== version) return false;
      if (room.players.length === 0) rooms.delete(pin);
      else rooms.set(pin, { version: version + 1, json: JSON.stringify(room) });
      return true;
    },
    pins: () => [...rooms.keys()],
  };
}

module.exports = { createMemoryStore };
