// @vitest-environment node
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { linesFromBlocks } from '@/components/aiDraft/ocr'
import { detectInLines } from '@/components/aiDraft/privateData'

/**
 * REAL OCR sanity check (not part of the normal run).
 *
 * Runs the actual tesseract.js engine (Arabic + English, the same LSTM language data the app self-hosts) on a fake
 * screenshot and feeds its words through the real detectors. It only runs when AI_DRAFT_OCR_SAMPLE points at a PNG
 * (for example a fake ticket screenshot holding demo.student@example.test and +31 6 12345678):
 *
 *   AI_DRAFT_OCR_SAMPLE=/path/to/sample.png npx vitest run src/test/aiDraftOcrReal.test.ts
 *
 * Node build of the engine, so it checks the recognition + detection pipeline, not the browser worker wiring.
 */
const SAMPLE = process.env.AI_DRAFT_OCR_SAMPLE

describe.skipIf(!SAMPLE || !existsSync(SAMPLE))('real OCR on a fake screenshot', () => {
  it('flags the fake email and the fake phone, with boxes inside the picture, and nothing else', async () => {
    const root = path.resolve(__dirname, '../../node_modules')
    const langDir = mkdtempSync(path.join(tmpdir(), 'emc-ocr-'))
    copyFileSync(path.join(root, '@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz'), path.join(langDir, 'ara.traineddata.gz'))
    copyFileSync(path.join(root, '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), path.join(langDir, 'eng.traineddata.gz'))

    const { createWorker } = await import('tesseract.js')
    const worker = await createWorker(['ara', 'eng'], 1, { langPath: langDir, gzip: true, cacheMethod: 'none' })
    try {
      const result = await worker.recognize(readFileSync(SAMPLE!), {}, { blocks: true })
      const findings = detectInLines(linesFromBlocks(result.data.blocks))
      const categories = [...new Set(findings.map((f) => f.category))].sort()

      expect(categories).toEqual(['email', 'phone'])
      for (const f of findings) {
        expect(f.box.x1).toBeGreaterThan(f.box.x0)
        expect(f.box.y1).toBeGreaterThan(f.box.y0)
        expect(f.box.x0).toBeGreaterThanOrEqual(0)
        expect(f.box.x1).toBeLessThanOrEqual(960)
        expect(f.box.y1).toBeLessThanOrEqual(560)
      }
      expect(JSON.stringify(findings)).not.toContain('example')
    } finally {
      await worker.terminate()
      rmSync(langDir, { recursive: true, force: true })
    }
  }, 120_000)
})
