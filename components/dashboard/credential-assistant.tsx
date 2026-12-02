import { Loader2, Sparkles } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type CredentialAssistantProps = {
  busy: 'fill' | 'ask' | null
  question: string
  answer: string | null
  onQuestionChange: (value: string) => void
  onFill: () => void
  onAsk: () => void
}

export function CredentialAssistant({
  busy,
  question,
  answer,
  onQuestionChange,
  onFill,
  onAsk,
}: CredentialAssistantProps) {
  function handleQuestionKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (question.trim() && busy === null) onAsk()
    }
  }

  return (
    <section
      aria-labelledby="credential-assistant-heading"
      className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 id="credential-assistant-heading" className="flex items-center gap-2 text-sm font-medium">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            Aegis assistant
          </h3>
          <p className="text-xs leading-5 text-muted-foreground">
            Reads the attached photo or PDF. Its output is a suggestion for you to check. The file is sent to Vercel AI
            Gateway to be read.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={onFill} disabled={busy !== null}>
          {busy === 'fill' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Auto-fill fields
        </Button>
      </div>

      <div className="flex gap-2">
        <Input
          aria-label="Ask the assistant about this document"
          placeholder="Ask, for example: who issued this?"
          value={question}
          maxLength={1_000}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleQuestionKeyDown}
        />
        <Button type="button" variant="secondary" onClick={onAsk} disabled={busy !== null || !question.trim()}>
          {busy === 'ask' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : 'Ask'}
        </Button>
      </div>

      {answer && (
        <p role="status" aria-live="polite" className="whitespace-pre-wrap rounded-md border border-border/60 bg-card p-3 text-sm leading-6">
          {answer}
        </p>
      )}
    </section>
  )
}
