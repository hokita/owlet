interface RowDeleteButtonProps {
  label: string
  disabled: boolean
  onClick: () => void
}

const SHOWN_ON_HOVER =
  'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100'
const OVER_ROW_ON_MOUSE =
  '[@media(hover:hover)]:absolute [@media(hover:hover)]:top-2 [@media(hover:hover)]:right-2'
const SCREEN_READER_ONLY_ON_TOUCH =
  '[@media(hover:none)]:sr-only [@media(hover:none)]:focus:not-sr-only [@media(hover:none)]:focus:opacity-100'

export default function RowDeleteButton({ label, disabled, onClick }: RowDeleteButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`shrink-0 cursor-pointer rounded-lg bg-white px-2 py-1 text-sm text-red-600 hover:bg-red-50 ${SHOWN_ON_HOVER} ${OVER_ROW_ON_MOUSE} ${SCREEN_READER_ONLY_ON_TOUCH}`}
    >
      Delete
    </button>
  )
}
