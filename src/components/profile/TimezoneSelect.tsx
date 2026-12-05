import { useMemo } from 'react'
import Select, { type SingleValue, type StylesConfig } from 'react-select'
import { isValidTimezone, listTimezones, timezoneOptionLabel } from '@/utils/userTimezone'

type Option = { value: string; label: string }

// Design-token values (tailwind.config.js) in rgb() form: react-select styles live in JS where Tailwind classes cannot reach.
const TOKENS = {
  customBlue: 'rgb(0, 119, 182)',
  deepBlue: 'rgb(12, 42, 75)',
  line: 'rgb(231, 227, 218)',
  paper2: 'rgb(243, 241, 234)',
  brand50: 'rgb(234, 246, 253)',
  white: 'rgb(255, 255, 255)',
  slate400: 'rgb(148, 163, 184)',
  red400: 'rgb(248, 113, 113)',
} as const

function buildStyles(compact: boolean, invalid: boolean): StylesConfig<Option, false> {
  return {
    control: (base, state) => ({
      ...base,
      minHeight: compact ? '2.5rem' : '3.5rem',
      borderRadius: '0.75rem',
      borderColor: invalid ? TOKENS.red400 : state.isFocused ? TOKENS.customBlue : TOKENS.line,
      backgroundColor: state.isFocused ? TOKENS.white : TOKENS.paper2,
      boxShadow: state.isFocused ? '0 0 0 4px rgba(0,119,182,0.14)' : 'none',
      textAlign: 'right' as const,
      direction: 'rtl' as const,
      cursor: 'pointer',
      fontSize: compact ? '0.8125rem' : '1rem',
    }),
    menu: (base) => ({
      ...base,
      borderRadius: '1rem',
      overflow: 'hidden',
      border: `1px solid ${TOKENS.line}`,
      textAlign: 'right' as const,
      direction: 'rtl' as const,
      zIndex: 60,
    }),
    menuPortal: (base) => ({ ...base, zIndex: 9999 }),
    option: (base, state) => ({
      ...base,
      textAlign: 'right' as const,
      backgroundColor: state.isSelected ? TOKENS.customBlue : state.isFocused ? TOKENS.brand50 : TOKENS.white,
      color: state.isSelected ? TOKENS.white : TOKENS.deepBlue,
      fontWeight: state.isSelected ? 800 : 600,
      fontSize: '0.875rem',
      padding: '10px 14px',
      cursor: 'pointer',
    }),
    singleValue: (base) => ({ ...base, color: TOKENS.deepBlue, fontWeight: 700, textAlign: 'right' as const }),
    placeholder: (base) => ({ ...base, color: TOKENS.slate400, fontWeight: 600, textAlign: 'right' as const }),
    input: (base) => ({ ...base, color: TOKENS.deepBlue, textAlign: 'right' as const }),
    indicatorSeparator: () => ({ display: 'none' }),
    dropdownIndicator: (base) => ({ ...base, color: TOKENS.slate400, paddingInlineEnd: 8 }),
  }
}

type Props = {
  value: string | null
  onChange: (timezone: string) => void
  /** DOM id of the search input, so a `<label htmlFor>` can name it. */
  inputId?: string
  instanceId?: string
  ariaLabel?: string
  invalid?: boolean
  disabled?: boolean
  /** A shorter control for cards and tables. */
  compact?: boolean
  /** Describes the control for a screen reader (the id of the hint / error element). */
  describedBy?: string
}

/** Searchable IANA time-zone list (Arabic names for the common zones, id otherwise). Search by Arabic name or by id («riyadh», «Asia/»). */
export default function TimezoneSelect({ value, onChange, inputId, instanceId = 'emc-timezone-select', ariaLabel = 'المنطقة الزمنية', invalid = false, disabled = false, compact = false, describedBy }: Props) {
  const options = useMemo<Option[]>(() => listTimezones().map((id) => ({ value: id, label: timezoneOptionLabel(id) })), [])
  const selected = value && isValidTimezone(value) ? (options.find((o) => o.value === value) ?? { value, label: timezoneOptionLabel(value) }) : null
  const styles = useMemo(() => buildStyles(compact, invalid), [compact, invalid])

  return (
    <div dir="rtl">
      <Select<Option, false>
        inputId={inputId}
        instanceId={instanceId}
        options={options}
        value={selected}
        onChange={(opt: SingleValue<Option>) => {
          if (opt) onChange(opt.value)
        }}
        isSearchable
        isDisabled={disabled}
        placeholder="ابحث عن مدينتك أو منطقتك الزمنية…"
        noOptionsMessage={() => 'لا توجد نتائج'}
        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
        menuPosition="fixed"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        styles={styles}
      />
    </div>
  )
}
