/* eslint-disable @next/next/no-img-element */
import { cn } from '@/lib/utils'

/** OnePercent brand: gold "1%" mark + wordmark. */
export function BrandLogo({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const mark = size === 'sm' ? 'h-5' : size === 'lg' ? 'h-8' : 'h-6'
  const text = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg'
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <img src="/brand/mark.png" alt="" className={cn(mark, 'w-auto')} />
      <span className={cn(text, 'font-serif font-semibold tracking-tight text-foreground')}>OnePercent</span>
    </span>
  )
}
