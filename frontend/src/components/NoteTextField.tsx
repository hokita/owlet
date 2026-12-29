import { useEffect, useId } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { MAX_NOTE_TEXT } from '../domain'
import { useAutoGrow } from '../useAutoGrow'

const COUNTER_FROM = 400

interface NoteTextFieldProps {
  label: string
  placeholder?: string
  value: string
  onChange: (value: string) => void
  inputRef: RefObject<HTMLTextAreaElement>
}

function isSubmitShortcut(e: KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return false
  return !e.nativeEvent.isComposing && e.keyCode !== 229
}

export default function NoteTextField({
  label,
  placeholder,
  value,
  onChange,
  inputRef,
}: NoteTextFieldProps) {
  const counterId = useId()
  const showCounter = value.length > COUNTER_FROM
  useAutoGrow(inputRef, value)

  useEffect(() => {
    inputRef.current?.focus()
  }, [inputRef])

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!isSubmitShortcut(e)) return
    e.preventDefault()
    e.currentTarget.form?.requestSubmit()
  }

  return (
    <>
      <textarea
        ref={inputRef}
        rows={1}
        aria-label={label}
        placeholder={placeholder}
        enterKeyHint="enter"
        maxLength={MAX_NOTE_TEXT}
        aria-describedby={showCounter ? counterId : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className="min-h-11 w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2 text-base leading-6"
      />
      {showCounter && (
        <p id={counterId} className="text-right text-xs text-gray-500">
          {value.length}/{MAX_NOTE_TEXT}
        </p>
      )}
    </>
  )
}
