import { describe, expect, it } from 'vitest'
import { arTypes, arTypesObject, arUnsavedChanges } from '@/lib/arabicCount'

describe('Arabic number agreement of the email pages', () => {
  it('«نوع» takes the form of its number (one, two, 3-10, 11+)', () => {
    expect([1, 2, 3, 10, 11, 25].map(arTypes)).toEqual(['نوع واحد', 'نوعان', '3 أنواع', '10 أنواع', '11 نوعًا', '25 نوعًا'])
    expect([1, 2, 5, 12].map(arTypesObject)).toEqual(['نوعًا واحدًا', 'نوعين', '5 أنواع', '12 نوعًا'])
  })

  it('«تغيير غير محفوظ» agrees in number and gender', () => {
    expect([1, 2, 3, 10, 11].map(arUnsavedChanges)).toEqual([
      'تغيير واحد غير محفوظ', 'تغييران غير محفوظان', '3 تغييرات غير محفوظة', '10 تغييرات غير محفوظة', '11 تغييرًا غير محفوظًا',
    ])
  })
})
