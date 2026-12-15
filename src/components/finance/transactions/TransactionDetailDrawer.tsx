import { useCallback } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import type { FinancialTransaction } from '@/types/intelligence'
import { financeSectionBase } from '@/utils/financeNav'
import TransactionStatusBadge, { TransactionTypeBadge } from './TransactionStatusBadge'
import FinanceDate from '@/components/finance/FinanceDate'
import { formatMoney } from '@/utils/financeFormatters'
import { CenteredDialog } from '@/components/ui/CenteredDialog'

function DetailRow({ label, value, ltr, dateValue, showTime }: {
  label: string
  value?: string
  ltr?: boolean
  dateValue?: string | null
  showTime?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] py-3 last:border-0">
      <dt className="shrink-0 text-[11px] font-black text-[#94A3B8]">{label}</dt>
      <dd className={`text-left text-[12px] font-bold text-[#0F172A] ${ltr ? 'font-mono' : ''}`} dir={ltr ? 'ltr' : 'rtl'}>
        {dateValue !== undefined ? <FinanceDate value={dateValue} showTime={showTime} /> : value}
      </dd>
    </div>
  )
}

export default function TransactionDetailDrawer({
  tx,
  onClose,
}: {
  tx: FinancialTransaction | null
  onClose: () => void
}) {
  const { pathname } = useLocation()
  const base = financeSectionBase(pathname)

  const copyRef = useCallback((text: string) => {
    void navigator.clipboard.writeText(text)
  }, [])

  if (!tx) return null

  // The shell (src/components/ui/CenteredDialog.tsx): centered, focus trapped and returned, Escape for the top layer only,
  // the page behind does not scroll.
  return (
    <CenteredDialog
      open
      onClose={onClose}
      size="md"
      testId="transaction-detail"
      closeLabel="إغلاق"
      initialFocus="panel"
      eyebrow={<span className="text-customBlue">تفاصيل المعاملة</span>}
      title={<span className="font-mono" dir="ltr">#{tx.id}</span>}
      bodyClassName="bg-white"
      footer={
        <>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyRef(String(tx.id))}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] px-4 py-2.5 text-[12px] font-black text-[#0C2A4B]"
            >
              <Copy className="h-4 w-4" aria-hidden />
              نسخ المرجع
            </button>
            {tx.payment_id != null && (
              <Link
                to={`${base}/payments`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0077B6] px-4 py-2.5 text-[12px] font-black text-white"
              >
                <ExternalLink className="h-4 w-4" aria-hidden />
                المدفوعات
              </Link>
            )}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-[#94A3B8]">
            <Check className="h-3 w-3" aria-hidden />
            لا تتوفر عمليات استرداد أو إلغاء لهذه المعاملة من هذه الشاشة.
          </p>
        </>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <TransactionStatusBadge status={tx.status} type={tx.type} />
        <TransactionTypeBadge type={tx.type} />
      </div>

      <p className="font-mono text-2xl font-black tabular-nums whitespace-nowrap text-[#0F172A]" dir="ltr">
        {formatMoney(tx.amount, tx.currency)}
      </p>

      <dl className="mt-6">
        <DetailRow label="الوصف" value={tx.description?.trim() || '—'} />
        <DetailRow label="العملة" value={tx.currency} ltr />
        <DetailRow label="تاريخ التنفيذ" dateValue={tx.occurred_at || tx.created_at} showTime ltr />
        <DetailRow label="تاريخ الإنشاء" dateValue={tx.created_at} showTime ltr />
        {tx.payment_id != null && (
          <DetailRow label="مرجع الدفع" value={String(tx.payment_id)} ltr />
        )}
        {tx.registration_id != null && (
          <DetailRow label="مرجع التسجيل" value={String(tx.registration_id)} ltr />
        )}
      </dl>

      {tx.user && (
        <section className="mt-6 rounded-2xl border border-[#E2E8F0] bg-[#F6F8FB] p-4">
          <h3 className="text-[11px] font-black text-[#64748B]">المستخدم</h3>
          <p className="mt-2 text-[13px] font-black text-[#0F172A]">{tx.user.name || '—'}</p>
          <p className="text-[12px] font-semibold text-[#64748B]" dir="ltr">{tx.user.email}</p>
        </section>
      )}
    </CenteredDialog>
  )
}
