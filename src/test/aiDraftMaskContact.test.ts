import { describe, expect, it } from 'vitest'
import { detectInText, maskContactData } from '@/components/aiDraft/privateData'

/**
 * maskContactData: the copy sent to the AI when the user picks «استخدام نسخة بدون هذه البيانات». Same rules as the alert
 * (detectInText), so what triggers it is exactly what is masked. All values are fake.
 */
describe('maskContactData', () => {
  it('masks an email', () => {
    expect(maskContactData('راسلني على test.user@example.com شكرًا')).toBe('راسلني على [بريد محذوف] شكرًا')
  })

  it('masks Dutch numbers with +31 and 0031, and the local Saudi 05xx shape', () => {
    expect(maskContactData('هاتفي +31 6 12345678 الآن')).toBe('هاتفي [هاتف محذوف] الآن')
    expect(maskContactData('أو 0031612345678')).toBe('أو [هاتف محذوف]')
    expect(maskContactData('جوال 0501234567')).toBe('جوال [هاتف محذوف]')
    expect(maskContactData('جوال 050 123 4567 مساءً')).toBe('جوال [هاتف محذوف] مساءً')
  })

  it('masks Arabic-Indic digits and keeps the surrounding text as written', () => {
    expect(maskContactData('اتصل ٠٥٠١٢٣٤٥٦٧ بعد العصر')).toBe('اتصل [هاتف محذوف] بعد العصر')
    expect(maskContactData('رقمي ۰۵۰۱۲۳۴۵۶۷')).toBe('رقمي [هاتف محذوف]')
  })

  it('masks several values over several lines and keeps the line breaks', () => {
    expect(maskContactData('سطر a@b.co\r\nوسطر +31612345678\nأخير')).toBe('سطر [بريد محذوف]\r\nوسطر [هاتف محذوف]\nأخير')
  })

  it('sees through direction marks around a number', () => {
    expect(maskContactData('رقمي ‎+31612345678‎ هنا')).toBe('رقمي ‎[هاتف محذوف]‎ هنا')
  })

  it('leaves dates, times, prices and ordinary numbers alone', () => {
    const plain = 'الورشة يوم 2027-01-12 الساعة 18:00 حتى 20:30، الرسوم 150 يورو أو 1.250,00، القاعة 3، النسخة 2.4.1، 12/05/2027'
    expect(maskContactData(plain)).toBe(plain)
    expect(detectInText(plain)).toEqual([])
  })

  it('a masked text no longer triggers the alert', () => {
    const masked = maskContactData('بريدي x@y.org وهاتفي 0612345678')
    expect(detectInText(masked)).toEqual([])
    expect(masked).toBe('بريدي [بريد محذوف] وهاتفي [هاتف محذوف]')
  })
})
