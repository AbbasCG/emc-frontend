import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { CircleSlash, FileText, RotateCcw, SearchX, ShieldAlert, WifiOff } from 'lucide-react'
import { MUSAED_CONFIG, MUSAED_REFUSAL_TEXT } from './musaedConfig'
import { suggestedQuestions } from './sections'
import type { MusaedChatEntry } from './useMusaedChat'

const S = MUSAED_CONFIG.states

/** «بيانات تجريبية» — on every synthetic reply and in the welcome notice. */
export function SyntheticBadge() {
  return (
    <span
      data-testid="musaed-synthetic-badge"
      className="inline-flex items-center rounded-full border border-accent-200 bg-accent-50 px-2 py-0.5 text-xs font-semibold leading-4 text-accent-800"
    >
      {MUSAED_CONFIG.syntheticLabel}
    </span>
  )
}

function AssistantShell({ children, synthetic, tone = 'default' }: { children: ReactNode; synthetic: boolean; tone?: 'default' | 'muted' | 'alert' }) {
  const toneClass =
    tone === 'alert'
      ? 'border-danger/20 bg-white'
      : tone === 'muted'
        ? 'border-line bg-paper2/60'
        : 'border-line bg-white'
  return (
    <div className="flex flex-col items-start">
      <div className={`w-full max-w-[92%] rounded-2xl rounded-ss-md border px-3.5 py-3 text-sm leading-7 text-ink-500 shadow-emc-xs ${toneClass}`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-navy">{S.assistantLabel}</span>
          {synthetic && <SyntheticBadge />}
        </div>
        {children}
      </div>
    </div>
  )
}

export function MusaedMessage({
  entry,
  pending,
  reducedMotion,
  onRetry,
  onAsk,
  canAct,
  retryable,
}: {
  entry: MusaedChatEntry
  /** The user's latest question while it is still being sent. */
  pending: boolean
  reducedMotion: boolean
  onRetry: (errorId: string) => void
  onAsk: (question: string) => void
  /** False while a question is in flight: retry / suggestion buttons wait. */
  canAct: boolean
  /** Only the last entry's failure can be retried; older ones stay as a record without the button. */
  retryable: boolean
}) {
  // one short fade when a message arrives, then it stays still while being read
  const enter = reducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12 } }
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const } }

  return (
    <motion.li {...enter} className="list-none" data-testid={`musaed-entry-${entry.role}`}>
      {entry.role === 'user' && (
        <div className="flex flex-col items-end">
          <span className="sr-only">{S.userLabel}:</span>
          <p
            aria-busy={pending || undefined}
            className="max-w-[88%] whitespace-pre-line break-words rounded-2xl rounded-se-md bg-navy px-3.5 py-2.5 text-sm leading-7 text-white shadow-emc-sm"
          >
            {entry.text}
          </p>
          {pending && <span className="mt-1 text-xs text-ink-400">{S.sending}</span>}
        </div>
      )}

      {entry.role === 'assistant' && entry.reply.kind === 'answer' && (
        <AssistantShell synthetic={entry.reply.synthetic}>
          <p className="whitespace-pre-line break-words">{entry.reply.text}</p>
          {entry.reply.sources.length > 0 && (
            <div className="mt-3 border-t border-line pt-2.5">
              <p className="mb-1.5 text-xs font-semibold text-ink-400">{S.sourcesTitle}</p>
              {/* phase 1: example chips only — never links */}
              <ul className="flex flex-wrap gap-1.5" data-testid="musaed-sources">
                {entry.reply.sources.map((source) => (
                  <li
                    key={source.id}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-paper px-2 py-1 text-xs text-ink-500"
                  >
                    <FileText aria-hidden className="h-3.5 w-3.5 shrink-0 text-ocean" />
                    <span className="truncate font-medium">{source.title}</span>
                    {source.section && <span className="shrink-0 text-ink-400">· {source.section}</span>}
                    <span className="shrink-0 rounded-md bg-paper2 px-1.5 text-xs font-semibold text-ink-500">{S.sourceExampleTag}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AssistantShell>
      )}

      {entry.role === 'assistant' && entry.reply.kind === 'no_answer' && (
        <AssistantShell synthetic={entry.reply.synthetic} tone="muted">
          <p className="flex items-start gap-2 break-words">
            <SearchX aria-hidden className="mt-1.5 h-4 w-4 shrink-0 text-ink-300" />
            <span>{entry.reply.text}</span>
          </p>
          <p className="mt-1.5 text-xs leading-6 text-ink-400">{S.noAnswerHint}</p>
        </AssistantShell>
      )}

      {entry.role === 'assistant' && entry.reply.kind === 'refused' && (
        <AssistantShell synthetic={entry.reply.synthetic} tone="muted">
          {/* uniform text only: whatever a server sent is never shown, and it never says whether a record exists */}
          <p className="flex items-start gap-2" data-testid="musaed-refusal">
            <ShieldAlert aria-hidden className="mt-1.5 h-4 w-4 shrink-0 text-ocean" />
            <span>{MUSAED_REFUSAL_TEXT}</span>
          </p>
          <div className="mt-2 text-xs leading-6 text-ink-400">
            <span>{S.refusalSuggestionLead} </span>
            <button
              type="button"
              disabled={!canAct}
              onClick={() => onAsk(suggestedQuestions(entry.section)[0] ?? '')}
              className="rounded-lg font-semibold text-customBlue underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:cursor-not-allowed disabled:opacity-60"
            >
              «{suggestedQuestions(entry.section)[0]}»
            </button>
          </div>
        </AssistantShell>
      )}

      {entry.role === 'error' && (
        <div className="flex flex-col items-start">
          <div
            className={`w-full max-w-[92%] rounded-2xl rounded-ss-md border bg-white px-3.5 py-3 text-sm leading-7 text-ink-500 shadow-emc-xs ${entry.reason === 'cancelled' ? 'border-line' : 'border-danger/20'}`}
          >
            <p className="flex items-start gap-2">
              {entry.reason === 'cancelled' ? (
                <CircleSlash aria-hidden className="mt-1.5 h-4 w-4 shrink-0 text-ink-300" />
              ) : (
                <WifiOff aria-hidden className="mt-1.5 h-4 w-4 shrink-0 text-danger" />
              )}
              <span>{entry.reason === 'cancelled' ? S.cancelled : S.connectionError}</span>
            </p>
            {retryable && (
              <button
                type="button"
                disabled={!canAct}
                onClick={() => onRetry(entry.id)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy shadow-emc-xs transition hover:border-customBlue/40 hover:text-customBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RotateCcw aria-hidden className="h-3.5 w-3.5" />
                {S.retryLabel}
              </button>
            )}
          </div>
        </div>
      )}
    </motion.li>
  )
}

/** «مساعد يبحث…» — three soft dots; with reduced motion, static text only. */
export function MusaedTypingIndicator({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <li className="flex list-none flex-col items-start" data-testid="musaed-typing">
      <div className="inline-flex items-center gap-2 rounded-2xl rounded-ss-md border border-line bg-white px-3.5 py-2.5 text-xs font-medium text-ink-400 shadow-emc-xs">
        <span>{S.typing}</span>
        {!reducedMotion && (
          <span aria-hidden className="flex items-center gap-1" data-testid="musaed-typing-dots">
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-ocean/70"
                animate={{ opacity: [0.25, 1, 0.25] }}
                transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
              />
            ))}
          </span>
        )}
      </div>
    </li>
  )
}
