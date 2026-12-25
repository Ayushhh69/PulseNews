import { defineConfig, loadEnv } from 'vite';
import reactNativeWeb from 'vite-plugin-react-native-web';
import proxyHandler from './api/proxy.js';
import summarizeHandler from './api/summarize.js';
import readerHandler from './api/reader.js';

const DEV_CACHE_MS = 10 * 60 * 1000;

/**
 * Local stand-in for Vercel, so `npm run web` and `vite preview` can load
 * articles. It runs the real function in api/proxy.js (same allow-list, same
 * key handling) with NEWSAPI_KEY and GNEWS_KEY read from .env. The function
 * keeps its own in-memory cache (api/_lib/newsCache.js), which lasts as long
 * as this server does, so a reloading dev session does not spend the free
 * API tiers' daily quota. Its statuses and headers are passed through.
 * It is not part of the production build.
 */
function localNewsProxy() {
  const handler = async (req, res) => {
    const send = (status, body) => {
      res.statusCode = status;
      if (body === undefined) {
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };

    const targetUrl = new URL(req.url, 'http://localhost').searchParams.get(
      'targetUrl',
    );

    // The request and response shapes api/proxy.js expects from Vercel
    let status = 200;
    const vercelRes = {
      setHeader(name, value) {
        res.setHeader(name, value);
        return vercelRes;
      },
      status(code) {
        status = code;
        return vercelRes;
      },
      json: body => send(status, body),
      end: () => send(status),
    };
    await proxyHandler({ method: req.method, query: { targetUrl } }, vercelRes);
  };

  return {
    name: 'pulse-local-news-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/proxy', handler);
    },
  };
}

/**
 * Local stand-in for Vercel for the other functions in api/. Each runs as
 * it does in production: the real handler, given Vercel's request and
 * response shapes, with its environment variables read from .env. Answers
 * carrying a public Cache-Control (the ones the edge would cache) are kept
 * in memory for the dev session, so a reload does not ask twice.
 */
function localFunctions(functions) {
  const cache = new Map();

  const adapt = handler => async (req, res) => {
    const url = new URL(req.originalUrl || req.url, 'http://localhost');
    const cacheKey = url.pathname + url.search;

    const send = (status, headers, body) => {
      res.statusCode = status;
      for (const [name, value] of Object.entries(headers)) {
        res.setHeader(name, value);
      }
      if (body === undefined) {
        return res.end();
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };

    const cached = req.method === 'GET' && cache.get(cacheKey);
    if (cached && Date.now() - cached.at < DEV_CACHE_MS) {
      return send(200, cached.headers, cached.body);
    }

    let status = 200;
    const headers = {};
    const vercelRes = {
      setHeader(name, value) {
        headers[name] = value;
        return vercelRes;
      },
      status(code) {
        status = code;
        return vercelRes;
      },
      json(body) {
        const cacheControl = String(headers['Cache-Control'] || '');
        if (req.method === 'GET' && status === 200 && /public/.test(cacheControl)) {
          cache.set(cacheKey, { at: Date.now(), headers, body });
        }
        send(status, headers, body);
      },
      end: () => send(status, headers),
    };
    await handler(
      {
        method: req.method,
        query: Object.fromEntries(url.searchParams),
        headers: req.headers,
        socket: req.socket,
      },
      vercelRes,
    );
  };

  const mount = server => {
    for (const [path, handler] of Object.entries(functions)) {
      server.middlewares.use(path, adapt(handler));
    }
  };

  return {
    name: 'pulse-local-functions',
    configureServer: mount,
    configurePreviewServer: mount,
  };
}

export default defineConfig(({ mode }) => {
  // Make the keys in .env visible to the local proxy; they are never bundled
  const env = loadEnv(mode, process.cwd(), '');
  for (const name of ['NEWSAPI_KEY', 'GNEWS_KEY', 'ANTHROPIC_API_KEY']) {
    if (env[name] && !process.env[name]) {
      process.env[name] = env[name];
    }
  }

  return {
    plugins: [
      reactNativeWeb(),
      localNewsProxy(),
      localFunctions({
        '/api/summarize': summarizeHandler,
        '/api/reader': readerHandler,
      }),
    ],
    build: {
      outDir: 'dist',
    },
    // Suppress Vite 8 deprecation warning by defining the optimizeDeps block safely
    optimizeDeps: {
      esbuildOptions: {
        resolveExtensions: [
          '.web.js',
          '.web.jsx',
          '.web.ts',
          '.web.tsx',
          '.js',
          '.jsx',
          '.ts',
          '.tsx',
        ],
      },
    },
  };
});
