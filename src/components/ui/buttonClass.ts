import clsx from 'clsx'

export type ButtonVariant = 'primary' | 'outline' | 'soft' | 'ghost' | 'danger' | 'quiet'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base =
  'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-row font-medium transition-[background-color,border-color,color,opacity,transform] duration-150 disabled:pointer-events-none disabled:opacity-45'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  outline: 'border border-line-strong bg-main text-ink shadow-nav hover:bg-field',
  soft: 'bg-field text-ink hover:bg-track',
  ghost: 'text-ink-2 hover:bg-field hover:text-ink',
  quiet: 'text-accent-ink hover:text-ink',
  danger: 'border border-red-soft bg-red-soft text-red-ink hover:brightness-[0.97]',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-(--control-sm) px-2.5 text-small',
  md: 'h-(--control-md) px-3 text-small',
  lg: 'h-(--control-lg) px-4.5 text-body',
}

const iconSizes: Record<ButtonSize, string> = { sm: 'size-(--control-sm)', md: 'size-(--control-md)', lg: 'size-(--control-lg)' }

/** Button classes, used by <Button>. The heights grow on touch screens (--control-* in index.css). */
export function buttonClass({ variant = 'outline', size = 'md', iconOnly = false, className }: { variant?: ButtonVariant; size?: ButtonSize; iconOnly?: boolean; className?: string }) {
  return clsx(base, variants[variant], iconOnly ? clsx(iconSizes[size], 'p-0') : sizes[size], className)
}
