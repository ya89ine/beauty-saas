import Link from 'next/link'
import { BrandLogo } from '@/components/brand-logo'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface-gradient flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo size="lg" />
          </Link>
        </div>
        {children}
      </div>
    </div>
  )
}
