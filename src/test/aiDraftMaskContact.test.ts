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

  it.each([
    ['06 12345678'],
    ['06-12345678'],
    ['0612345678'],
    ['020 123 4567'],
    ['(050) 123 4567'],
  ])('masks the Dutch local number %s', (num) => {
    expect(detectInText(`بلّغني على ${num} شكرًا`)).toEqual(['phone'])
    expect(maskContactData(`بلّغني على ${num} شكرًا`)).toBe('بلّغني على [هاتف محذوف] شكرًا')
  })

  it('reads no-break / figure / narrow spaces as spaces and en / em dashes as «-», in the match and in the sent copy', () => {
    for (const sep of ['\u00A0', '\u2007', '\u202F']) {
      expect(detectInText(`هاتفي +31${sep}6${sep}12345678`)).toEqual(['phone'])
      expect(maskContactData(`هاتفي${sep}+31${sep}6${sep}12345678 الآن`)).toBe('هاتفي [هاتف محذوف] الآن')
    }
    for (const dash of ['\u2013', '\u2014']) {
      expect(detectInText(`جوال 06${dash}12345678`)).toEqual(['phone'])
      expect(maskContactData(`من 10:00 ${dash} 12:00، جوال 06${dash}12345678`)).toBe('من 10:00 - 12:00، جوال [هاتف محذوف]')
    }
  })

  it('a «00» after «:», «.» or «,» is the tail of an amount or a time, never an international prefix', () => {
    expect(detectInText('الرسوم 150.00 500 600 700')).toEqual([])
    expect(detectInText('المبلغ 1,00 500 600 700')).toEqual([])
    expect(detectInText('الساعة 18:00 500 600 700')).toEqual([])
    // after a label (no digit before the «:») a number is still a phone
    expect(maskContactData('Tel:0612345678')).toBe('Tel:[هاتف محذوف]')
    expect(maskContactData('هاتف 010-1234567')).toBe('هاتف [هاتف محذوف]')
    // a real 00 prefix is still a phone
    expect(detectInText('اتصل 0031 6 12345678')).toEqual(['phone'])
  })

  it.each([['2027-01-12'], ['12/01/2027'], ['18:00'], ['10:00 - 12:00'], ['10:00 \u2013 12:00'], ['150'], ['1500.00'], ['2027'], ['4.2.1'], ['error 500'], ['1234567890'], ['18:00 12345678'], ['1500.00 1234567'], ['2027-01-12 10:00'], ['0x80070005'], ['012345']])(
    'leaves %s unmasked',
    (plain) => {
      expect(detectInText(plain)).toEqual([])
      expect(maskContactData(plain)).toBe(plain.replace(/\u2013/g, '-'))
    },
  )
})
