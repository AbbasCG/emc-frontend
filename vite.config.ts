import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { readFileSync, rmSync } from 'node:fs'
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer'

/**
 * Keep the local build byte-identical to the deployed one.
 *
 * `public/fonts/thmanyah/` holds the 3.6MB OTF master set. It is gitignored, so CI and
 * production never have it — but Vite copies `public/` verbatim, so on a developer
 * machine it landed in `dist/` and made every local measurement (Lighthouse, bundle
 * budget) describe a payload no user ever downloads. Nothing references these files
 * since the woff2 became the single provisioning layer, so drop them from the output.
 */
function dropLocalOnlyFonts() {
  return {
    name: 'emc-drop-local-only-fonts',
    apply: 'build' as const,
    closeBundle() {
      rmSync(path.resolve(import.meta.dirname, 'dist/fonts/thmanyah'), { recursive: true, force: true })
    },
  }
}

/**
 * Self-hosted OCR assets for the screenshot privacy gate («صياغة بالذكاء الاصطناعي»).
 *
 * The in-browser OCR (tesseract.js) needs four files at runtime: its worker, the WASM core and the Arabic and English
 * language data. They are served from OUR origin under `/ocr/` (never a CDN), so no network call carries image data and a
 * locked-down CSP (`connect-src 'self'`) keeps working. They are copied from the pinned npm packages at build time (and
 * served from node_modules by the dev server), so nothing binary is committed. Only the LSTM + SIMD core is shipped.
 */
const OCR_ASSETS: Array<{ name: string; from: string }> = [
  { name: 'worker.min.js', from: 'tesseract.js/dist/worker.min.js' },
  { name: 'tesseract-core-simd-lstm.wasm.js', from: 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js' },
  { name: 'ara.traineddata.gz', from: '@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz' },
  { name: 'eng.traineddata.gz', from: '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz' },
]

function selfHostedOcrAssets(): Plugin {
  const fileOf = (from: string) => path.resolve(import.meta.dirname, 'node_modules', from)

  return {
    name: 'emc-self-hosted-ocr',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const asset = OCR_ASSETS.find((a) => `/${a.name}` === (req.url ?? '').split('?')[0])
        if (!asset) return next()
        res.setHeader('Content-Type', asset.name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        // Versioned by the pinned npm packages, so the browser may keep them. Production: give /ocr/ a matching
        // Cache-Control on the web server (these files carry no content hash in their name).
        res.setHeader('Cache-Control', 'public, max-age=86400')
        res.end(readFileSync(fileOf(asset.from)))
      })
    },
    generateBundle() {
      for (const asset of OCR_ASSETS) {
        this.emitFile({ type: 'asset', fileName: `ocr/${asset.name}`, source: readFileSync(fileOf(asset.from)) })
      }
    },
  }
}

/**
 * Top-level package name for a module id, or `null` for first-party source.
 *
 * Matching on the path boundary rather than with `id.includes(...)` matters: a
 * substring rule like `id.includes('react/')` also catches `react-smooth` and friends,
 * which pulled recharts' dependency tree into the eagerly-preloaded react chunk and made
 * every visitor download the charting library on first paint.
 */
function packageOf(id: string): string | null {
  const m = /node_modules[\\/](?:\.pnpm[\\/])?((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id)
  return m ? m[1].replace(/\\/g, '/') : null
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    dropLocalOnlyFonts(),
    selfHostedOcrAssets(),
    ViteImageOptimizer({
      png: { quality: 82 },
      jpeg: { quality: 82 },
      jpg: { quality: 82 },
      webp: { lossless: false, quality: 82 },
      includePublic: true,
      logStats: true,
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      // The per-build «[PLUGIN_TIMINGS] JavaScript callbacks ran for …» report is informational only (the image optimizer's
      // closeBundle dominates it); it printed on every `npm run build` and read like a problem. Profile with `node --cpu-prof` instead.
      checks: { bundlerTimings: false },
      output: {
        manualChunks(id) {
          const pkg = packageOf(id)
          if (pkg === null) return undefined

          // Only the always-needed core is hand-chunked. Everything else returns
          // `undefined` so rolldown places it with the lazy route chunks that import
          // it — a manual name would instead pin it into one shared chunk that
          // index.html modulepreloads, making every visitor pay for it on first paint.
          if (pkg === 'react' || pkg === 'react-dom' || pkg === 'scheduler') return 'vendor-react'
          if (pkg === 'react-router') return 'vendor-router'
          if (pkg === 'framer-motion' || pkg === 'motion-dom' || pkg === 'motion-utils') {
            return 'vendor-motion'
          }
          if (pkg === 'axios') return 'vendor-http'

          return undefined
        },
      },
    },
  },
})
// restart
