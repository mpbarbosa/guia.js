import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { resolve, dirname } from 'path';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';

// Filesystem path of this repository. fileURLToPath (not new URL().pathname),
// so a checkout path with spaces or other escaped characters, or a Windows
// path, resolves correctly.
const projectRoot = dirname(fileURLToPath(import.meta.url));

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

// Plugin: ship the SIDRA offline data (libs/sidra/*.json, tracked in git) at
// /libs/sidra/ — emitted into dist/ on build and served by the dev server.
// The app fetches ./libs/sidra/tab6579_municipios.json. publicDir (public/) is
// gitignored apart from a few files, so relying on a hand-made
// public/libs/sidra/ left fresh checkouts without it and failed the deploy
// preflight. libs/sidra/ stays the single source of truth.
function sidraOfflineData(sidraDir) {
  const URL_PREFIX = '/libs/sidra/';
  // Fetched by src/utils/ibge-data-formatter.ts as ./libs/sidra/tab6579_municipios.json.
  const REQUIRED_FILE = 'tab6579_municipios.json';
  const jsonFiles = () => readdirSync(sidraDir).filter((f) => f.endsWith('.json'));
  return {
    name: 'guia-sidra-offline-data',
    buildStart() {
      // The app fetches this exact file; another .json must not satisfy the check.
      if (!existsSync(resolve(sidraDir, REQUIRED_FILE))) {
        this.error(`SIDRA offline data missing: ${resolve(sidraDir, REQUIRED_FILE)} not found`);
      }
    },
    generateBundle() {
      for (const file of jsonFiles()) {
        this.emitFile({
          type: 'asset',
          fileName: `libs/sidra/${file}`,
          source: readFileSync(resolve(sidraDir, file)),
        });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith(URL_PREFIX)) return next();
        const file = decodeURIComponent(path.slice(URL_PREFIX.length));
        if (!jsonFiles().includes(file)) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(readFileSync(resolve(sidraDir, file)));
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

  const paratySrc = resolve(projectRoot, '../paraty_geoservices/src/index.ts');
  const paratyChangeDetectionSrc = resolve(
    projectRoot,
    '../paraty_geoservices/src/application/services/ChangeDetectionCoordinator.ts'
  );

  return {
    plugins: [
      tailwindcss(),
      resolveJsToTs(),
      sidraOfflineData(resolve(projectRoot, 'libs/sidra')),
      ...(existsSync(paratySrc) && existsSync(paratyChangeDetectionSrc)
        ? [resolveParatyGeoservicesCDN(paratySrc, paratyChangeDetectionSrc)]
        : []),
      vue(),
    ],
    resolve: {
      alias: (() => {
        const here = projectRoot;
        // bessa_patterns.ts, ibira.js and paraty_geocore.js are now published npm
        // packages resolved from node_modules — no alias needed.

        // catas_altas_speech: prefer the local sibling repo when present (offline /
        // Docker / hermetic builds), otherwise fall back to the jsDelivr CDN URL,
        // which Rollup leaves external and the browser resolves via the importmap.
        const cataDist = resolve(here, '../catas_altas_speech/dist/esm/index.js');
        const cataSrc  = resolve(here, '../catas_altas_speech/src/index.ts');
        const cataCDN  = 'https://cdn.jsdelivr.net/gh/mpbarbosa/catas_altas_speech@0.1.3/dist/esm/index.js';

        return {
          'catas_altas_speech': existsSync(cataDist) ? cataDist : existsSync(cataSrc) ? cataSrc : cataCDN,
        };
      })(),
    },
    root: 'src',
    base: './',
    envDir: '..', // .env files live in project root, not in src/
    publicDir: '../public', // service-worker.js, icons, offline.html (SIDRA data comes from sidraOfflineData())
    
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
