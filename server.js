// Local development: the Next.js pages plus the multiplayer server. In
// production the pages are static files and server/lambda.js runs the game.
const { createServer } = require('http');
const next = require('next');
const { attachGameServer } = require('./server/localServer');

const hostname = 'localhost';
const port = Number(process.env.PORT) || 3000;

const app = next({ dev: true, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => handle(req, res));
  attachGameServer(server);
  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
