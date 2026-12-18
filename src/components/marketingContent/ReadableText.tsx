import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Long text for reading (descriptions, briefs, captions, notes) across the «الإعلام والتسويق» pages: the EMC font at a comfortable
 * size, steady line height, a sensible line length, and the author's own structure kept — paragraphs (blank lines), line breaks, and
 * lists (lines starting with «-», «•», «*», or a number such as «1-», «1.», «1)», «١-»). Web addresses become links that stay
 * selectable and copyable (left-to-right, wrapped anywhere). Nothing is rewritten: the text is shown as typed, only laid out.
 */

/** Reading width and rhythm, for blocks of the module's long text. */
export const READING_TEXT = 'max-w-[70ch] text-[15px] font-medium leading-[1.9] text-navy'
/** A field label above a reading block. */
export const READING_LABEL = 'text-[13px] font-black text-ink-500'

const BULLET = /^\s*[-•*–]\s+/
const NUMBERED = /^\s*[0-9\u0660-\u0669]{1,3}\s*[-.)\u066B:]\s*/
const URL = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/g

type Block = { kind: 'p'; lines: string[] } | { kind: 'ul' | 'ol'; items: string[] }

/** Splits text into paragraphs and lists (pure; exported for tests). */
export function readingBlocks(text: string): Block[] {
  const blocks: Block[] = []
  const chunks = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
  for (const chunk of chunks) {
    const lines = chunk.split('\n').filter((l) => l.trim() !== '')
    let para: string[] = []
    let list: { kind: 'ul' | 'ol'; items: string[] } | null = null
    const flushPara = () => {
      if (para.length) blocks.push({ kind: 'p', lines: para })
      para = []
    }
    const flushList = () => {
      if (list) blocks.push(list)
      list = null
    }
    for (const line of lines) {
      const kind = NUMBERED.test(line) ? 'ol' : BULLET.test(line) ? 'ul' : null
      if (kind) {
        flushPara()
        if (!list || list.kind !== kind) {
          flushList()
          list = { kind, items: [] }
        }
        list.items.push(line.replace(kind === 'ol' ? NUMBERED : BULLET, '').trim())
      } else {
        flushList()
        para.push(line.trim())
      }
    }
    flushPara()
    flushList()
  }

  return blocks
}

/** Text with its web addresses as links (left-to-right, selectable, wrapped anywhere). */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL)

  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ?
          <a
            key={i}
            href={part.startsWith('http') ? part : `https://${part}`}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="font-latin break-all text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-600"
          >
            {part}
          </a>
        : <Fragment key={i}>{part}</Fragment>,
      )}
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
            <p key={i}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  <Linkified text={l} />
                </Fragment>
              ))}
            </p>
          )
        }
        const List = b.kind === 'ol' ? 'ol' : 'ul'

        return (
          <List key={i} className={cn('space-y-1 ps-5 marker:font-bold marker:text-ink-400', b.kind === 'ol' ? 'list-decimal' : 'list-disc')}>
            {b.items.map((item, j) => <li key={j} className="ps-1"><Linkified text={item} /></li>)}
          </List>
        )
      })}
    </div>
  )
}
