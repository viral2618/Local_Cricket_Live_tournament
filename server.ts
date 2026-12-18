import path from 'path';
import http from 'http';
import { createRequire } from 'module';

const require = createRequire(__filename);
const dotenv = require(require.resolve('dotenv', {
  paths: [__dirname, path.resolve(__dirname, 'packages/api')],
}));

dotenv.config({ path: path.resolve(__dirname, 'packages/api/.env'), override: true });
dotenv.config({ path: path.resolve(__dirname, 'packages/web/.env.local'), override: true });
process.env.PORT = '3000';

// Guard against unconfigured .env.example placeholder values injected by preview hosts
const isPlaceholderEnv = (val?: string): boolean => {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return (
    v.includes('your-api.up.railway.app') ||
    v.includes('your-project.supabase.co') ||
    v.includes('yourdomain.com') ||
    v.includes('your-app.vercel.app') ||
    v.includes('your-service-role-key') ||
    v.includes('your-anon-key') ||
    /^g-x+$/.test(v) ||
    /^ca-pub-x+$/.test(v)
  );
};

if (isPlaceholderEnv(process.env.NEXT_PUBLIC_API_URL)) process.env.NEXT_PUBLIC_API_URL = '';
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_GA_ID)) delete process.env.NEXT_PUBLIC_GA_ID;
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_ADSENSE_ID)) delete process.env.NEXT_PUBLIC_ADSENSE_ID;
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_SUPABASE_URL)) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (isPlaceholderEnv(process.env.SUPABASE_URL)) delete process.env.SUPABASE_URL;
if (isPlaceholderEnv(process.env.SUPABASE_SERVICE_KEY)) delete process.env.SUPABASE_SERVICE_KEY;
if (isPlaceholderEnv(process.env.SUPABASE_ANON_KEY)) delete process.env.SUPABASE_ANON_KEY;
if (isPlaceholderEnv(process.env.WEB_URL)) process.env.WEB_URL = process.env.APP_URL || 'http://localhost:3000';
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_WEB_URL)) process.env.NEXT_PUBLIC_WEB_URL = process.env.APP_URL || '';
if (isPlaceholderEnv(process.env.NEXT_PUBLIC_SITE_URL)) process.env.NEXT_PUBLIC_SITE_URL = process.env.APP_URL || '';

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
  const handleUpgrade = nextApp.getUpgradeHandler();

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

  io.attach(httpServer, { destroyUpgrade: false });
  httpServer.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (url.startsWith('/socket.io')) return;
    if (url.startsWith('/_next/')) {
      void handleUpgrade(req, socket, head).catch(() => {
        try { socket.destroy(); } catch {}
      });
      return;
    }
    try { socket.destroy(); } catch {}
  });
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
