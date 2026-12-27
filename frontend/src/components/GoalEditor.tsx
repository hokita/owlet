import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { MAX_GOAL_TEXT, goalTextLength } from '../goals'
import { useAutoGrow } from '../useAutoGrow'

const COUNTER_FROM = 150

interface GoalEditorProps {
  label: string
  initial: string
  submitLabel: string
  placeholder?: string
  onSubmit: (text: string) => Promise<void> | void
  onCancel: () => void
  clearOnSubmit?: boolean
}

export default function GoalEditor({
  label,
  initial,
  submitLabel,
  placeholder,
  onSubmit,
  onCancel,
  clearOnSubmit = false,
}: GoalEditorProps) {
  const [text, setText] = useState(initial)
  const [sending, setSending] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(inputRef, text)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const length = goalTextLength(text)
  const canSubmit = length > 0 && !sending

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault()
    if (!canSubmit) return
    const draft = text
    setSending(true)
    try {
      await onSubmit(draft.trim())
      if (clearOnSubmit) setText((current) => (current === draft ? '' : current))
    } catch {
      inputRef.current?.focus()
    } finally {
      setSending(false)
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
      return
    }
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    e.preventDefault()
    void handleSubmit()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <textarea
        ref={inputRef}
        aria-label={label}
        placeholder={placeholder}
        rows={1}
        value={text}
        maxLength={MAX_GOAL_TEXT}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        className="min-h-11 w-full resize-none rounded-lg border border-blue-300 bg-white px-3 py-2 text-base leading-6"
      />
      <div className="flex items-center justify-end gap-2">
        {text.length > COUNTER_FROM && (
          <span className="mr-auto text-xs text-gray-500">
            {text.length}/{MAX_GOAL_TEXT}
          </span>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 cursor-pointer rounded-lg border border-gray-300 bg-white px-4 text-sm text-gray-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="min-h-11 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:cursor-default disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
