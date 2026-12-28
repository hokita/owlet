import { Plus } from 'lucide-react'

interface AddRowButtonProps {
  label: string
  onClick: () => void
  buttonRef?: (button: HTMLButtonElement | null) => void
}

export default function AddRowButton({ label, onClick, buttonRef }: AddRowButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full cursor-pointer items-center gap-1.5 text-left text-base text-blue-600"
    >
      <Plus aria-hidden="true" className="size-4" />
      {label}
    </button>
  )
}
