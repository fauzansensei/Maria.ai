import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { apiApp } from './src/server/api.ts';
import { attachLiveWebSocketServer } from './src/server/liveBridge.ts';
import { attachSyncWebSocketServer } from './src/server/syncBridge.ts';
import { createCyberShieldMiddleware } from './src/server/security/index.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === `--${name}` && args[i + 1]) return args[i + 1];
    if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
  }
  return undefined;
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const cliPort = Number(readCliArg('port'));
  const envPort = isProd
    ? Number(process.env.PORT)
    : Number(process.env.DEV_PORT);
  const port =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : Number.isFinite(envPort) && envPort > 0
      ? envPort
      : 3000;
  const host = readCliArg('host') || '0.0.0.0';

  // Enable reverse proxy trust (e.g. Vercel, Cloudflare, Google Cloud Run)
  app.set('trust proxy', 1);

  // Allow screen capture, camera, and microphone across supported browser contexts
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'display-capture=*, camera=*, microphone=*');
    next();
  });

  // Global adaptive cyber shield for exploit/scanner probes across all HTTP paths
  app.use(createCyberShieldMiddleware());

  // Mount API app
  app.use(apiApp);

  const publicPath = path.join(__dirname, 'public');
  const distPath = path.join(__dirname, 'dist');

  app.get(['/cookies', '/kebijakan-cookies'], (_req, res) => {
    res.sendFile(path.join(publicPath, 'cookies.html'));
  });

  app.get(['/terms', '/ketentuan-layanan', '/tos'], (_req, res) => {
    res.sendFile(path.join(publicPath, 'terms.html'));
  });

  app.get(['/help', '/bantuan', '/faq'], (_req, res) => {
    res.sendFile(path.join(publicPath, 'help.html'));
  });

  app.use(
    '/.well-known',
    express.static(path.join(publicPath, '.well-known'), {
      dotfiles: 'allow',
      setHeaders: (res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
      },
    })
  );

  app.get(['/privacy', '/kebijakan-privasi'], (_req, res) => {
    res.sendFile(path.join(publicPath, 'privacy.html'));
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client which attempts an HMR WebSocket connection to port 24678
    // even when hmr/ws are disabled in middlewareMode, causing console errors & unhandled rejections
    // behind Cloud Run reverse proxies. Preserve exports (updateStyle, createHotContext) without connecting WS.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patchedCode = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          'void 0;'
        );
        res
          .status(200)
          .set({
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          .end(patchedCode);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) {
        return next();
      }
      if (req.path.startsWith('/assets/')) {
        return res.status(404).type('text/plain').end('Asset not found');
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    app.use(express.static(distPath, { dotfiles: 'allow' }));
    app.use(express.static(publicPath, { dotfiles: 'allow' }));
    app.get('/assets/*', (_req, res) => {
      res.status(404).type('text/plain').end('Asset not found');
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = app.listen(port, host, () => {
    console.log(`Maria AI server running on http://${host}:${port} (${isProd ? 'production' : 'development'})`);
  });

  httpServer.on('error', (err) => {
    console.error(`Failed to bind Maria AI server on ${host}:${port}:`, err);
    process.exit(1);
  });

  attachLiveWebSocketServer(httpServer);
  attachSyncWebSocketServer(httpServer);
}

startServer().catch((err) => {
  console.error('Failed to start Maria AI server:', err);
  process.exit(1);
});
