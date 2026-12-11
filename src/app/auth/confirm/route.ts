import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'

import { createClient } from '@/lib/supabase/server'

// Opens an access link generated from the Équipe page:
//   /auth/confirm?token_hash=…&type=recovery&next=/reset-password
// Verifies the one-time token, opens the session, then lets the person choose
// their own password.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const next = searchParams.get('next') ?? '/reset-password'
  const safeNext = next.startsWith('/') ? next : '/reset-password'

  if (tokenHash && type) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`)
  }

  return NextResponse.redirect(
    `${origin}/login?error=${encodeURIComponent('Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau lien à la gérante du centre.')}`,
  )
}
