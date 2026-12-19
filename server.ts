import path from 'path';
import http from 'http';
import { createRequire } from 'module';

const require = createRequire(__filename);
const dotenv = require(require.resolve('dotenv', {
  paths: [__dirname, path.resolve(__dirname, 'packages/api')],
}));

dotenv.config({ path: path.resolve(__dirname, 'packages/api/.env'), override: true });
dotenv.config({ path: path.resolve(__dirname, 'packages/web/.env.local'), override: true });

// Guard against placeholder env values copied from .env.example so browser
// requests use the same-origin unified server instead of dead example domains.
if (/your-api\.up\.railway\.app|yourdomain\.com/i.test(process.env.NEXT_PUBLIC_API_URL || '')) {
  process.env.NEXT_PUBLIC_API_URL = '';
}
if (/yourdomain\.com/i.test(process.env.NEXT_PUBLIC_SITE_URL || '')) {
  process.env.NEXT_PUBLIC_SITE_URL = process.env.APP_URL || '';
}
if (/yourdomain\.com/i.test(process.env.NEXT_PUBLIC_WEB_URL || '')) {
  process.env.NEXT_PUBLIC_WEB_URL = process.env.APP_URL || '';
}
process.env.PORT = '3000';

const next = require(require.resolve('next', {
  paths: [path.resolve(__dirname, 'packages/web')],
}));

async function bootstrap() {
  const { app: apiApp, io, startApiRuntime, flushLiveScores } = await import('./packages/api/src/index');

  const dev = process.env.NODE_ENV !== 'production';
  const port = 3000;
  const hostname = '0.0.0.0';

  const nextApp = next({
    dev,
    dir: path.resolve(__dirname, 'packages/web'),
    hostname,
    port,
  });
  const handle = nextApp.getRequestHandler();

  await nextApp.prepare();

  const httpServer = http.createServer((req, res) => {
    const url = req.url || '/';
    if (
      url.startsWith('/api/') ||
      url === '/api' ||
      url === '/health' ||
      url.startsWith('/commentary/')
    ) {
      return apiApp(req, res);
    }
    return handle(req, res);
  });

  io.attach(httpServer);
  startApiRuntime();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try { await flushLiveScores(signal); } catch {}
    try { io.close(); } catch {}
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('SIGINT', () => { void shutdown('SIGINT'); });

  httpServer.listen(port, hostname, () => {
    console.log(`> Gullycast unified server ready on http://${hostname}:${port} (dev=${dev})`);
  });
}

bootstrap().catch((err: unknown) => {
  console.error('Failed to start unified server:', err);
  process.exit(1);
});
