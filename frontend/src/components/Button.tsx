import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary'

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: 'bg-blue-600 font-semibold text-white disabled:bg-gray-100 disabled:text-gray-500',
  secondary: 'border border-gray-300 bg-white text-gray-700',
}

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant: Variant
  type: 'button' | 'submit'
}

export default function Button({ variant, type, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 text-sm disabled:cursor-default ${VARIANT_CLASSES[variant]}`}
    />
  )
}
