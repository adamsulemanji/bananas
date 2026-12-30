const { createServer } = require('http');
const { Server } = require('socket.io');
const next = require('next');
const { registerGameServer } = require('./server/gameServer');

const dev = process.env.NODE_ENV !== 'production';
const hostname = 'localhost';
const port = Number(process.env.PORT) || 3000;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (err) {
      console.error('Error occurred handling', req.url, err);
      res.statusCode = 500;
      res.end('internal server error');
    }
  });

  const io = new Server(server, {
    cors: {
      origin: dev ? `http://localhost:${port}` : process.env.PRODUCTION_URL,
      methods: ['GET', 'POST'],
    },
  });
  registerGameServer(io);

  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
