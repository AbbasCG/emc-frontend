import { describe, expect, it } from 'vitest'
import { buildApplied, composeDescription, linesToList, listToLines, renderSection, taskSections, ticketSections } from '@/components/aiDraft/compose'
import type { TaskDraft, TicketDraft } from '@/api/aiDraftApi'

const ticket: TicketDraft = {
  title: 'تعذّر رفع المرفقات في صفحة التذكرة',
  problemDescription: 'يظهر خطأ عند رفع صورة أثناء إنشاء التذكرة.',
  expectedBehavior: 'أن تُرفع الصورة وتظهر في المرفقات.',
  acceptanceCriteria: ['تُرفع الصورة بنجاح', 'تظهر معاينة الصورة'],
  stepsToReproduce: ['افتح صفحة التذكرة', 'اختر صورة'],
}

const task: TaskDraft = {
  title: 'تصميم منشور الورشة',
  requirement: 'تصميم منشور لإعلان الورشة.',
  deliverables: 'ملف PNG وملف المصدر.',
  acceptanceCriteria: ['يطابق الهوية البصرية'],
}

describe('list helpers', () => {
  it('splits one item per line and removes bullets and numbers', () => {
    expect(linesToList('- أ\n* ب\n• ج\n1. د\n٢) ه\n\n  و  ')).toEqual(['أ', 'ب', 'ج', 'د', '٢) ه', 'و'])
  })

  it('listToLines handles null and empty', () => {
    expect(listToLines(null)).toBe('')
    expect(listToLines(['أ', 'ب'])).toBe('أ\nب')
  })
})

describe('renderSection', () => {
  it('writes «heading:» then the text, a list as dash lines, and nothing for an empty body', () => {
    expect(renderSection({ heading: 'وصف المشكلة', kind: 'text', body: ' نص ' })).toBe('وصف المشكلة:\nنص')
    expect(renderSection({ heading: 'معايير القبول', kind: 'list', body: 'أ\n\n- ب' })).toBe('معايير القبول:\n- أ\n- ب')
    expect(renderSection({ heading: 'x', kind: 'text', body: '   ' })).toBe('')
    expect(renderSection({ heading: 'x', kind: 'list', body: '\n\n' })).toBe('')
  })
})

describe('ticket description', () => {
  it('uses the four Arabic headings, in order, separated by a blank line', () => {
    expect(composeDescription(ticketSections(ticket))).toBe(
      [
        'وصف المشكلة:\nيظهر خطأ عند رفع صورة أثناء إنشاء التذكرة.',
        'السلوك المتوقع:\nأن تُرفع الصورة وتظهر في المرفقات.',
        'معايير القبول:\n- تُرفع الصورة بنجاح\n- تظهر معاينة الصورة',
        'خطوات إعادة المشكلة:\n- افتح صفحة التذكرة\n- اختر صورة',
      ].join('\n\n'),
    )
  })

  it('keeps only the sections the user left included', () => {
    const sections = ticketSections(ticket).map((s) => (s.key === 'expected' || s.key === 'steps' ? { ...s, include: false } : s))
    const text = composeDescription(sections)
    expect(text).toContain('وصف المشكلة:')
    expect(text).toContain('معايير القبول:')
    expect(text).not.toContain('السلوك المتوقع')
    expect(text).not.toContain('خطوات إعادة المشكلة')
  })

  it('omits the steps when the user supplied none (null) and starts such a section unchecked', () => {
    const sections = ticketSections({ ...ticket, stepsToReproduce: null })
    expect(sections.find((s) => s.key === 'steps')?.include).toBe(false)
    expect(composeDescription(sections)).not.toContain('خطوات إعادة المشكلة')
  })

  it('uses the edited body, not the original draft', () => {
    const sections = ticketSections(ticket).map((s) => (s.key === 'problem' ? { ...s, body: 'نص معدّل' } : s))
    expect(composeDescription(sections)).toContain('وصف المشكلة:\nنص معدّل')
  })
})

describe('task description', () => {
  it('uses the three Arabic headings', () => {
    expect(composeDescription(taskSections(task))).toBe(
      ['المطلوب:\nتصميم منشور لإعلان الورشة.', 'المخرجات:\nملف PNG وملف المصدر.', 'معايير القبول:\n- يطابق الهوية البصرية'].join('\n\n'),
    )
  })
})

describe('buildApplied', () => {
  it('returns null for a field the user left out, so the form keeps what it had', () => {
    const sections = ticketSections(ticket).map((s) => ({ ...s, include: false }))
    expect(buildApplied('عنوان', false, sections)).toEqual({ title: null, description: null })
  })

  it('returns the trimmed title and the composed description', () => {
    expect(buildApplied('  عنوان  ', true, taskSections(task))).toEqual({ title: 'عنوان', description: composeDescription(taskSections(task)) })
  })

  it('does not apply an empty title even when it is ticked', () => {
    expect(buildApplied('   ', true, []).title).toBeNull()
  })
})
