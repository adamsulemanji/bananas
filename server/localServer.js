const { randomUUID } = require('crypto');
const { WebSocketServer } = require('ws');
const { createGameService } = require('./gameService');
const { createMemoryStore } = require('./memoryStore');

// Serves the game at /ws on an existing HTTP server, standing in for API Gateway.
function attachGameServer(httpServer, { store = createMemoryStore(), ...options } = {}) {
  const sockets = new Map();
  const send = async (conn, message) => {
    const socket = sockets.get(conn);
    if (socket?.readyState !== 1) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
  const service = createGameService({ store, send, ...options });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
  // Next.js uses the same server for hot reloading, so leave other paths alone.
  httpServer.on('upgrade', (request, socket, head) => {
    if (new URL(request.url, 'http://localhost').pathname !== '/ws') return;
    wss.handleUpgrade(request, socket, head, (ws) => {
      const conn = randomUUID();
      sockets.set(conn, ws);
      ws.on('message', (data) => service.handle(conn, data.toString()));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => {
        sockets.delete(conn);
        service.disconnect(conn).catch(console.error);
      });
    });
  });
  return { store, sockets, close: () => sockets.forEach((socket) => socket.terminate()) };
}

module.exports = { attachGameServer };
