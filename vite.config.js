import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { resolve, dirname } from 'path';
import { existsSync } from 'fs';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { readFile } from 'fs/promises';
import { siblingDir } from './jest.siblings.js';

// Filesystem path of this repository. fileURLToPath (not new URL().pathname),
// so a checkout path with spaces or other escaped characters, or a Windows
// path, resolves correctly.
const projectRoot = dirname(fileURLToPath(import.meta.url));

// Build stamp: the source commit and the moment this bundle was built, shown in
// the footer version badge. A tree with uncommitted changes gets a "-dirty"
// suffix so a bundle is never mistaken for the commit it was not built from.
// Falls back to GITHUB_SHA (CI) and then 'unknown' (no .git, e.g. Docker).
function readGitCommit() {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: projectRoot, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
    const dirty = execSync('git status --porcelain --untracked-files=no', { cwd: projectRoot, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim() !== '';
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : 'unknown';
  }
}

// Plugin: resolve .js imports to .ts when the .ts file exists (gradual migration support)
//
// enforce: 'pre' is required. Without it Vite's built-in resolver runs first,
// finds a same-named .js file on disk and never consults this plugin, so a
// stale .js twin of a .ts module silently ships in the bundle (it did, for
// five src/utils/ modules, until they were deleted). Running first makes the
// .ts sibling always win. Importers inside node_modules are left alone so a
// package that ships .ts sources next to its compiled .js keeps resolving to
// the compiled output.
function resolveJsToTs() {
  return {
    name: 'resolve-js-to-ts',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!source.startsWith('.') || !source.endsWith('.js') || !importer) return null;
      const importerPath = importer.split('?')[0];
      if (importerPath.includes('/node_modules/')) return null;
      const base = resolve(dirname(importerPath), source);
      const tsPath = base.replace(/\.js$/, '.ts');
      if (existsSync(tsPath)) return tsPath;
      return null;
    }
  };
}

// Plugin: resolve the paraty_geoservices CDN URL to the local sibling repo source
// when the repo is present (Docker build, local dev with sibling repo cloned).
// This bundles the provider inline and eliminates the runtime CDN fetch, which
// prevents network-dependent failures in E2E tests and improves build hermeticity.
function resolveParatyGeoservicesCDN(paratySrc, paratyChangeDetectionSrc) {
  // All CDN entry-point URLs for paraty_geoservices that should be resolved to
  // the local sibling repo source. This includes both the CJS and ESM index
  // paths so that provider re-exports (BrowserGeolocationProvider, etc.) are
  // bundled inline and do not require a live CDN fetch at runtime.
  const CDN_URLS = [
    'https://cdn.jsdelivr.net/gh/mpbarbosa/paraty_geoservices@v1.6.5/dist/index.js',
    'https://cdn.jsdelivr.net/gh/mpbarbosa/paraty_geoservices@v1.6.5/dist/esm/index.js',
  ];
  const CHANGE_DETECTION_CDN_URL = 'https://cdn.jsdelivr.net/gh/mpbarbosa/paraty_geoservices@v1.6.5/dist/esm/application/services/ChangeDetectionCoordinator.js';
  return {
    name: 'resolve-paraty-geoservices-cdn',
    enforce: 'pre',
    resolveId(source) {
      if (CDN_URLS.includes(source)) return paratySrc;
      if (source === CHANGE_DETECTION_CDN_URL) return paratyChangeDetectionSrc;
      return null;
    },
  };
}

// Plugin (dev server only): serve maplibre-gl's worker file as it ships.
//
// MapLibreDisplayer passes `maplibre-gl/dist/maplibre-gl-worker.mjs?url` to
// setWorkerUrl(). In a build that is a plain copied asset; in dev the URL is
// /@fs/.../maplibre-gl-worker.mjs and Vite would transform it like app code.
// The file contains a non-literal dynamic import(), so the transform prepends
// `import { injectQuery } from "/@vite/client"`, and every map worker then
// runs its own HMR client: one extra websocket per worker, and a
// "ReferenceError: document is not defined" in the worker on each CSS
// hot-update. Answering the request before Vite's transform middleware gives
// dev the same untransformed worker production runs.
function serveMaplibreWorkerUntransformed() {
  const WORKER_SUFFIX = '/maplibre-gl/dist/maplibre-gl-worker.mjs';
  return {
    name: 'serve-maplibre-worker-untransformed',
    apply: 'serve',
    configureServer(server) {
      const workerFile = createRequire(import.meta.url)
        .resolve('maplibre-gl/dist/maplibre-gl-worker.mjs');
      // Registered directly (not returned), so it runs before Vite's own middlewares.
      // Only the bare URL the worker is started from: the app's own
      // `...worker.mjs?url` import must still reach Vite, which answers it
      // with `export default "<url>"`.
      server.middlewares.use((req, res, next) => {
        if (!(req.url ?? '').endsWith(WORKER_SUFFIX)) return next();
        readFile(workerFile)
          .then((body) => {
            res.setHeader('Content-Type', 'text/javascript');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(body);
          })
          .catch(next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const envVars = loadEnv(mode, process.cwd(), '');

  // When VITE_AWS_LBS_BASE_URL is empty the browser uses relative /api/* URLs,
  // which this proxy forwards to AWS server-side — no CORS preflight needed.
  const awsProxyTarget =
    envVars.VITE_AWS_LBS_BASE_URL ||
    'https://b2inkriw8k.execute-api.us-east-1.amazonaws.com';

  // Sibling checkouts are found by jest.siblings.js ($GUIA_SIBLINGS_DIR, then
  // ../<name>, then next to the main checkout when this is a git worktree), so
  // a build from .claude/worktrees/<name>/ bundles the same local source as a
  // build from the main checkout instead of falling back to CDN imports.
  const paratyRoot = siblingDir('paraty_geoservices');
  const paratySrc = resolve(paratyRoot, 'src/index.ts');
  const paratyChangeDetectionSrc = resolve(
    paratyRoot,
    'src/application/services/ChangeDetectionCoordinator.ts'
  );

  return {
    define: {
      __GIT_COMMIT__: JSON.stringify(readGitCommit()),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [
      tailwindcss(),
      resolveJsToTs(),
      serveMaplibreWorkerUntransformed(),
      ...(existsSync(paratySrc) && existsSync(paratyChangeDetectionSrc)
        ? [resolveParatyGeoservicesCDN(paratySrc, paratyChangeDetectionSrc)]
        : []),
      vue(),
    ],
    resolve: {
      alias: (() => {
        const cataRoot = siblingDir('catas_altas_speech');
        // bessa_patterns.ts, ibira.js and paraty_geocore.js are now published npm
        // packages resolved from node_modules — no alias needed.

        // catas_altas_speech: prefer the local sibling repo when present (offline /
        // Docker / hermetic builds), otherwise fall back to the jsDelivr CDN URL,
        // which Rollup leaves external and the browser resolves via the importmap.
        const cataDist = resolve(cataRoot, 'dist/esm/index.js');
        const cataSrc  = resolve(cataRoot, 'src/index.ts');
        const cataCDN  = 'https://cdn.jsdelivr.net/gh/mpbarbosa/catas_altas_speech@0.1.3/dist/esm/index.js';

        return {
          'catas_altas_speech': existsSync(cataDist) ? cataDist : existsSync(cataSrc) ? cataSrc : cataCDN,
        };
      })(),
    },
    root: 'src',
    base: './',
    envDir: '..', // .env files live in project root, not in src/
    publicDir: '../public', // service-worker.js, icons, offline.html
    
    build: {
      outDir: '../dist',
      emptyOutDir: true,
      minify: 'terser',
      sourcemap: true,
      target: 'es2022', // Support modern browsers with top-level await
      
      terserOptions: {
        compress: {
          drop_console: false, // Keep console logs for debugging
          drop_debugger: true,
        },
      },
      
      rollupOptions: {
        input: {
          main: './src/index.html',
        },
        output: {
          // Let Vite automatically chunk based on dynamic imports
          // This is simpler and more maintainable
          manualChunks(id) {
            // MapLibre GL JS gets its own chunk (large, ~900KB)
            if (id.includes('maplibre-gl')) {
              return 'map';
            }

            // Bootstrap Icons gets its own chunk
            if (id.includes('bootstrap-icons')) {
              return 'ui';
            }

            // Vendor chunks for external dependencies
            if (id.includes('node_modules')) {
              return 'vendor';
            }
            
            // Speech synthesis modules
            if (id.includes('/speech/')) {
              return 'speech';
            }
            
            // Core modules
            if (id.includes('/core/')) {
              return 'core';
            }
            
            // Services
            if (id.includes('/services/')) {
              return 'services';
            }
            
            // Data processing
            if (id.includes('/data/')) {
              return 'data';
            }
            
            // HTML displayers
            if (id.includes('/html/')) {
              return 'html';
            }
            
            // Coordination
            if (id.includes('/coordination/')) {
              return 'coordination';
            }
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
          // .mjs assets (the maplibre-gl worker, imported with ?url) are
          // renamed .js: the prod nginx serves .mjs as application/octet-stream,
          // and a browser refuses to start a module worker with that type.
          assetFileNames: (assetInfo) => {
            const name = assetInfo.names?.[0] ?? assetInfo.name ?? '';
            return name.endsWith('.mjs')
              ? 'assets/[name]-[hash].js'
              : 'assets/[name]-[hash].[ext]';
          },
        },
      },
      
      // Performance optimizations
      chunkSizeWarningLimit: 500,
    },
    
    // Development server configuration
    server: {
      port: 9000,
      strictPort: false,
      open: false, // Don't auto-open browser
      cors: true,
      proxy: {
        '/api': {
          target: awsProxyTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
    
    // Preview server configuration
    preview: {
      port: 9001,
      strictPort: false,
      open: false, // Don't auto-open browser
    },
    
    // Optimize dependencies
    optimizeDeps: {
      include: ['ibira.js'],
    },
  };
});
