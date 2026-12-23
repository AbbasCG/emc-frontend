import { describe, expect, it } from 'vitest'
import { diffCounts, diffText, diffWords, MAX_EDIT_DISTANCE, sideOf, tokenize } from '@/components/marketingContent/assist/wordDiff'

/** The «الفرق» preview of the assistant window: word-level, LCS-based, Arabic and RTL safe, pure. */

describe('tokenize', () => {
  it('keeps Arabic words with their diacritics whole; Arabic punctuation and whitespace runs are their own tokens', () => {
    expect(tokenize('مُحَمَّدٌ،  عليّ؟\nنعم')).toEqual(['مُحَمَّدٌ', '،', '  ', 'عليّ', '؟', '\n', 'نعم'])
    expect(tokenize('#ورشة_الحوكمة 18:00')).toEqual(['#', 'ورشة_الحوكمة', ' ', '18', ':', '00'])
    expect(tokenize('')).toEqual([])
  })
})

describe('diffWords', () => {
  it('identical texts are one kept part; an empty side is one insertion / deletion', () => {
    expect(diffWords('نص واحد', 'نص واحد')).toEqual([{ type: 'equal', text: 'نص واحد' }])
    expect(diffWords('', '')).toEqual([])
    expect(diffWords('', 'جديد')).toEqual([{ type: 'insert', text: 'جديد' }])
    expect(diffWords('قديم', '')).toEqual([{ type: 'delete', text: 'قديم' }])
  })

  it('marks a replaced Arabic word as a deletion then an insertion, the rest kept', () => {
    expect(diffWords('سجّل الآن في الورشة', 'سجّل اليوم في الورشة')).toEqual([
      { type: 'equal', text: 'سجّل ' },
      { type: 'delete', text: 'الآن' },
      { type: 'insert', text: 'اليوم' },
      { type: 'equal', text: ' في الورشة' },
    ])
  })

  it('a proofreading fix of punctuation and hamza shows only those tokens', () => {
    const parts = diffWords('اهلا, كيف حالك ?', 'أهلًا، كيف حالك؟')
    expect(parts.filter((p) => p.type === 'delete').map((p) => p.text.trim())).toEqual(['اهلا,', '?'])
    expect(parts.filter((p) => p.type === 'insert').map((p) => p.text.trim())).toEqual(['أهلًا،', '؟'])
    expect(parts.some((p) => p.type === 'equal' && p.text.includes('كيف حالك'))).toBe(true)
  })

  it('folds a lone space between two changes into both sides (one deletion, one insertion)', () => {
    expect(diffWords('أ ب ج', 'د ه ج')).toEqual([
      { type: 'delete', text: 'أ ب' },
      { type: 'insert', text: 'د ه' },
      { type: 'equal', text: ' ج' },
    ])
  })

  it('a shortened text is mostly deletions; links and line breaks survive as kept parts', () => {
    const before = 'انضم إلينا في ورشة الحوكمة الرقمية يوم الخميس.\nسجّل من هنا: https://edumc.nl/w?via=ig1'
    const after = 'ورشة الحوكمة يوم الخميس.\nسجّل: https://edumc.nl/w?via=ig1'
    const parts = diffWords(before, after)
    expect(parts.filter((p) => p.type === 'insert')).toEqual([])
    expect(parts.find((p) => p.type === 'equal' && p.text.includes('https://edumc.nl/w?via=ig1'))).toBeTruthy()
    expect(sideOf(parts, 'before')).toBe(before)
    expect(sideOf(parts, 'after')).toBe(after)
  })

  it('always rebuilds both sides exactly (mixed RTL / LTR, emoji, numbers, newlines)', () => {
    const cases: Array<[string, string]> = [
      ['ورشة 🎯 مجانية\n\nالسعر: مجانًا', 'ورشة مجانية 🎯\nالسعر: مجانًا!'],
      ['Join us at 6 PM', 'انضم إلينا 6 مساءً'],
      ['a b c d e f', 'f e d c b a'],
      ['  مسافات   كثيرة  ', 'مسافات كثيرة'],
    ]
    for (const [a, b] of cases) {
      const parts = diffWords(a, b)
      expect(sideOf(parts, 'before')).toBe(a)
      expect(sideOf(parts, 'after')).toBe(b)
      // Never two neighbours of the same kind.
      parts.forEach((p, i) => i > 0 && expect(p.type).not.toBe(parts[i - 1].type))
    }
  })

  it('texts that differ in more edits than the bound: a line-level pass (said so), changed lines word by word, still exact', () => {
    const n = MAX_EDIT_DISTANCE
    const a = Array.from({ length: n }, (_, i) => `أ${i}`).join(' ')
    const b = Array.from({ length: n }, (_, i) => `ب${i}`).join(' ')
    const before = `بداية\n${a}\nسطر ثابت\nنهاية`
    const after = `بداية\n${b}\nسطر ثابت\nنهاية`
    const res = diffText(before, after)
    expect(res.coarse).toBe(true)
    expect(sideOf(res.parts, 'before')).toBe(before)
    expect(sideOf(res.parts, 'after')).toBe(after)
    expect(res.parts.find((p) => p.type === 'equal' && p.text.includes('سطر ثابت'))).toBeTruthy()
  })
})

/** A long caption: about 6000 characters of Arabic with hashtags, a link and line breaks. */
function longCaption(): string {
  const words = ['انضم', 'إلينا', 'في', 'ورشة', 'الحوكمة', 'الرقمية', 'للأساطيل،', 'حيث', 'نتعلّم', 'معًا', 'أفضل', 'الممارسات', 'الحديثة.']
  const lines: string[] = []
  let text = ''
  for (let i = 0; text.length < 6000; i++) {
    const line = Array.from({ length: 12 }, (_, j) => words[(i * 7 + j) % words.length]).join(' ') + ` ${i}`
    lines.push(line)
    text = lines.join('\n')
  }

  return `${text}\n#ورشة_الحوكمة https://edumc.nl/w?via=ig1`
}

describe('long texts (Myers, not a table)', () => {
  it('a ~6000-character text with edits near both ends gives a small word diff, fast', () => {
    const before = longCaption()
    expect(before.length).toBeGreaterThanOrEqual(6000)
    expect(tokenize(before).length).toBeGreaterThan(1900)
    const after = `أهلًا، ${before.replace('انضم', 'انضمّ')}`.replace('#ورشة_الحوكمة', '#ورشة_الحوكمة_2027')
    const t0 = performance.now()
    const res = diffText(before, after)
    const ms = performance.now() - t0
    expect(res.coarse).toBe(false)
    expect(sideOf(res.parts, 'before')).toBe(before)
    expect(sideOf(res.parts, 'after')).toBe(after)
    expect(res.parts.filter((p) => p.type !== 'equal').length).toBeLessThanOrEqual(6)
    expect(diffCounts(res.parts)).toEqual({ deleted: 2, inserted: 4 })
    expect(ms).toBeLessThan(250)
  })

  it('a proofread of the same text (a change every few lines) stays word-level and quick', () => {
    const before = longCaption()
    const after = before.replace(/الرقمية/g, 'الرقميّة').replace(/ في /g, ' فِي ')
    const t0 = performance.now()
    const res = diffText(before, after)
    const ms = performance.now() - t0
    expect(res.coarse).toBe(false)
    expect(sideOf(res.parts, 'after')).toBe(after)
    expect(res.parts.every((p) => p.type === 'equal' || /^(الرقمية|الرقميّة|في|فِي)$/.test(p.text.trim()))).toBe(true)
    expect(ms).toBeLessThan(1000)
  })

  it('two unrelated ~6000-character texts end within a bound (the line pass), still exact', () => {
    const before = longCaption()
    const after = before.split('').reverse().join('')
    const t0 = performance.now()
    const res = diffText(before, after)
    const ms = performance.now() - t0
    expect(res.coarse).toBe(true)
    expect(sideOf(res.parts, 'before')).toBe(before)
    expect(sideOf(res.parts, 'after')).toBe(after)
    expect(ms).toBeLessThan(3000)
  })
})

describe('diffCounts', () => {
  it('counts deleted and inserted words, not spaces', () => {
    expect(diffCounts(diffWords('سجّل الآن في الورشة', 'سجّل اليوم في الورشة القادمة'))).toEqual({ deleted: 1, inserted: 2 })
    expect(diffCounts(diffWords('نص', 'نص'))).toEqual({ deleted: 0, inserted: 0 })
  })
})
