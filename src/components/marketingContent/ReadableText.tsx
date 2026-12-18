import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { readingBlocks } from './programText'

/**
 * Long text for reading (descriptions, briefs, captions, notes) across the «الإعلام والتسويق» pages: the EMC font at a comfortable
 * size, steady line height, a sensible line length, and the author's own structure kept — paragraphs (blank lines), line breaks, and
 * lists (lines starting with «-», «•», «*», or a number such as «1-», «1.», «1)», «١-»). Web addresses become links that stay
 * selectable and copyable (left-to-right, wrapped anywhere). Nothing is rewritten: the text is shown as typed, only laid out
 * (a numbered item keeps its own number; spaces inside a line are kept).
 */

/** Reading width and rhythm, for blocks of the module's long text. */
export const READING_TEXT = 'max-w-[70ch] text-[15px] font-medium leading-[1.9] text-navy'
/** A field label above a reading block. */
export const READING_LABEL = 'text-[13px] font-black text-ink-500'

const URL = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/g
// Punctuation that ends a sentence rather than an address: shown as text after the link, never sent in its href.
const URL_TAIL = /[.,،؛;:!?؟)\]}»"'’”]+$/

/** Text with its web addresses as links (left-to-right, selectable, wrapped anywhere). */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL)

  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>
        const tail = URL_TAIL.exec(part)?.[0] ?? ''
        const address = tail ? part.slice(0, -tail.length) : part
        if (!address || address === 'www.') return <Fragment key={i}>{part}</Fragment>

        return (
          <Fragment key={i}>
            <a
              href={address.startsWith('http') ? address : `https://${address}`}
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="font-latin break-all text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600"
            >
              {address}
            </a>
            {tail}
          </Fragment>
        )
      })}
    </>
  )
}

export default function ReadableText({ text, className, empty }: { text: string | null | undefined; className?: string; empty?: ReactNode }) {
  const value = (text ?? '').trim()
  if (!value) return empty ? <>{empty}</> : <span className="text-ink-300">—</span>

  return (
    <div className={cn(READING_TEXT, 'space-y-3 break-words', className)} data-testid="readable-text">
      {readingBlocks(value).map((b, i) => {
        if (b.kind === 'p') {
          return (
            <p key={i} className="whitespace-pre-wrap">
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  <Linkified text={l} />
                </Fragment>
              ))}
            </p>
          )
        }
        if (b.kind === 'ol') {
          // Each item keeps the number its author typed, so a skipped or repeated number stays visible to a reviewer.
          return (
            <ol key={i} className="list-decimal space-y-1 ps-5 marker:font-bold marker:text-ink-400">
              {b.items.map((item, j) => <li key={j} value={b.numbers[j]} className="whitespace-pre-wrap ps-1"><Linkified text={item} /></li>)}
            </ol>
          )
        }

        return (
          <ul key={i} className="list-disc space-y-1 ps-5 marker:font-bold marker:text-ink-400">
            {b.items.map((item, j) => <li key={j} className="whitespace-pre-wrap ps-1"><Linkified text={item} /></li>)}
          </ul>
        )
      })}
    </div>
  )
}
