import { describe, expect, it } from 'vitest'
import { readingBlocks, splitDescriptionAxes } from '@/components/marketingContent/programText'
import { groupedReasons, headerDateLabel } from '@/components/marketingContent/card/cardModel'

/** Reading round — the pure helpers of the piece window: axes typed inside a description, and grouped alert reasons. */

describe('splitDescriptionAxes', () => {
  it('finds «محاور الورشة:» and the numbered lines under it (the owner\'s example: the description is only the axes)', () => {
    const text = 'محاور الورشة:\n1-هل يمكن الوثوق بحدسنا؟\n2-لماذا لا تتذكر العملة نتائجها؟\n3-مفارقة الأبواب الثلاثة\n4-مفارقة حفلة يد الميلاد\n5-فندق هيلبرت و مفهوم اللانهاية'
    expect(splitDescriptionAxes(text)).toEqual({
      intro: '',
      heading: 'محاور الورشة',
      lead: '',
      axes: ['هل يمكن الوثوق بحدسنا؟', 'لماذا لا تتذكر العملة نتائجها؟', 'مفارقة الأبواب الثلاثة', 'مفارقة حفلة يد الميلاد', 'فندق هيلبرت و مفهوم اللانهاية'],
      numbers: [1, 2, 3, 4, 5],
      rest: '',
    })
  })

  it('keeps the intro and what follows the list; bullets, Arabic digits, blank lines and «المحاور» work too', () => {
    const text = 'ورشة تفاعلية عن الاحتمالات.\nتناسب الجميع.\n\nالمحاور\n\n• الحدس\n• المفارقات\n\nالتسجيل مجاني.'
    const out = splitDescriptionAxes(text)
    expect(out?.intro).toBe('ورشة تفاعلية عن الاحتمالات.\nتناسب الجميع.')
    expect(out?.heading).toBe('المحاور')
    expect(out?.axes).toEqual(['الحدس', 'المفارقات'])
    expect(out?.rest).toBe('التسجيل مجاني.')

    expect(splitDescriptionAxes('محاور البرنامج:\n١. أولًا\n٢. ثانيًا')?.axes).toEqual(['أولًا', 'ثانيًا'])
    expect(splitDescriptionAxes('**محاور الدورة:**\r\n1) أ\r\n2) ب')?.axes).toEqual(['أ', 'ب'])
  })

  it('axes typed on the heading\'s own line, and a lead-in sentence after the colon', () => {
    expect(splitDescriptionAxes('محاور الورشة: 1- الحدس 2- المفارقات')?.axes).toEqual(['الحدس', 'المفارقات'])
    const lead = splitDescriptionAxes('محاور الورشة: نتناول فيها\n1- الحدس\n2- المفارقات')
    expect(lead?.lead).toBe('نتناول فيها')
    expect(lead?.axes).toEqual(['الحدس', 'المفارقات'])
  })

  it('a version, a range or a time is part of the text, not a new axis; typed numbers are kept', () => {
    const out = splitDescriptionAxes('محاور الورشة: 1- الذكاء الاصطناعي 2.0 للمعلمين 2- أدوات 10-15 دقيقة\n10:30 استراحة')
    expect(out?.axes).toEqual(['الذكاء الاصطناعي 2.0 للمعلمين', 'أدوات 10-15 دقيقة'])
    expect(out?.rest).toBe('10:30 استراحة')
    expect(splitDescriptionAxes('المحاور:\n١- أ\n٣- ب')?.numbers).toEqual([1, 3])
    expect(splitDescriptionAxes('المحاور:\n• أ\n• ب')?.numbers).toEqual([null, null])
  })

  it('never invents: prose without a list, or a heading-like phrase inside a sentence, is not split', () => {
    expect(splitDescriptionAxes(null)).toBeNull()
    expect(splitDescriptionAxes('')).toBeNull()
    expect(splitDescriptionAxes('ورشة عن الاحتمالات.')).toBeNull()
    expect(splitDescriptionAxes('محاور الورشة: الحدس والمفارقات')).toBeNull()
    expect(splitDescriptionAxes('المحاور الرئيسية للورشة هي:\n1- أ')).toBeNull()
    expect(splitDescriptionAxes('محاور الورشة:\nسنتحدث عن الحدس.')).toBeNull()
  })
})

describe('grouped header reasons', () => {
  it('one line per kind, the repeated verb dropped', () => {
    expect(groupedReasons(['تجاوز موعد تسليم المحتوى', 'تجاوز موعد تسليم التصميم'])).toBe('تجاوز موعد تسليم المحتوى، وموعد تسليم التصميم')
    expect(groupedReasons(['تجاوز موعد تسليم المحتوى', 'تجاوز موعد تسليم التصميم', 'تجاوز موعد النشر المخطط دون نشر'])).toBe(
      'تجاوز موعد تسليم المحتوى، وموعد تسليم التصميم، وموعد النشر المخطط دون نشر',
    )
    expect(groupedReasons(['ينقصها رابط البرنامج', 'الحملة موقوفة'])).toBe('ينقصها رابط البرنامج، والحملة موقوفة')
    expect(groupedReasons(['ينقصها رابط البرنامج'])).toBe('ينقصها رابط البرنامج')
    expect(groupedReasons([])).toBe('')
  })

  it('the header date label cannot be taken for the program date', () => {
    expect(headerDateLabel('مقترح')).toBe('النشر المقترح')
    expect(headerDateLabel('تسليم')).toBe('موعد التسليم')
    expect(headerDateLabel('النشر')).toBe('النشر')
  })
})

describe('readingBlocks', () => {
  it('a time, a decimal or a range at the start of a line stays text, untouched', () => {
    expect(readingBlocks('10:00 - 12:00 الجلسة الأولى\n3.5 ساعات تدريبية\n10-15 دقيقة')).toEqual([
      { kind: 'p', lines: ['10:00 - 12:00 الجلسة الأولى', '3.5 ساعات تدريبية', '10-15 دقيقة'] },
    ])
  })

  it('a numbered list keeps the numbers its author typed', () => {
    expect(readingBlocks('1- أ\n3- ب\n١٢. ج')).toEqual([{ kind: 'ol', items: ['أ', 'ب', 'ج'], numbers: [1, 3, 12] }])
    expect(readingBlocks('- أ\n• ب')).toEqual([{ kind: 'ul', items: ['أ', 'ب'] }])
  })
})
