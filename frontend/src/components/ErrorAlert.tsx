export default function ErrorAlert({ message, className }: { message: string; className: string }) {
  return (
    <p role="alert" className={`${className} rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700`}>
      {message}
    </p>
  )
}
