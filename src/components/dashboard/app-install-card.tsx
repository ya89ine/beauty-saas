'use client'

import { useEffect, useState } from 'react'
import { Bell, BellRing, Download, Share, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  getPushPublicKey,
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
} from '@/app/(dashboard)/dashboard/push-actions'

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i)
  return out
}

export function AppInstallCard() {
  const [ready, setReady] = useState(false)
  const [standalone, setStandalone] = useState(false)
  const [ios, setIos] = useState(false)
  const [pushSupported, setPushSupported] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const ua = navigator.userAgent
    setIos(/iPhone|iPad|iPod/i.test(ua))
    setStandalone(
      window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    )
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    setPushSupported(supported)
    if (supported) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setSubscribed(!!sub && Notification.permission === 'granted'))
        .catch(() => {})
        .finally(() => setReady(true))
    } else {
      setReady(true)
    }
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallEvent(e as InstallEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  async function enable() {
    setBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        toast.error('Notifications refusées. Autorisez-les dans les réglages du téléphone.')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const key = await getPushPublicKey()
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) })
      }
      const res = await savePushSubscription(JSON.parse(JSON.stringify(sub)), navigator.userAgent)
      if (res.error) {
        toast.error(res.error)
        return
      }
      setSubscribed(true)
      await sendTestPush()
      toast.success('Notifications activées sur cet appareil')
    } catch {
      toast.error('Impossible d’activer les notifications sur cet appareil.')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await removePushSubscription(sub.endpoint)
        await sub.unsubscribe()
      }
      setSubscribed(false)
      toast.success('Notifications désactivées sur cet appareil')
    } finally {
      setBusy(false)
    }
  }

  async function install() {
    if (!installEvent) return
    await installEvent.prompt()
    setInstallEvent(null)
  }

  if (!ready) return null
  // Installed and notifications on: nothing left to do.
  if (subscribed && (standalone || !ios)) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-3 shadow-card">
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <BellRing className="h-4 w-4 text-emerald-600" />
          Notifications activées sur cet appareil
        </span>
        <Button variant="ghost" size="sm" onClick={disable} disabled={busy}>
          Désactiver
        </Button>
      </div>
    )
  }

  const needsIosInstall = ios && !standalone

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <Smartphone className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1">
          <p className="font-semibold">Application mobile</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Installez OnePercent sur votre téléphone et recevez une notification à chaque nouvelle réservation.
          </p>

          {needsIosInstall ? (
            <ol className="mt-3 space-y-1.5 text-sm">
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs font-semibold">1</span>
                Dans Safari, touchez <Share className="inline h-4 w-4" /> <strong>Partager</strong>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs font-semibold">2</span>
                Choisissez <strong>« Sur l’écran d’accueil »</strong>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs font-semibold">3</span>
                Ouvrez l’app OnePercent et activez les notifications ici
              </li>
            </ol>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {installEvent && !standalone && (
                <Button variant="outline" onClick={install}>
                  <Download />
                  Installer l’application
                </Button>
              )}
              {pushSupported ? (
                <Button onClick={enable} disabled={busy}>
                  <Bell />
                  Activer les notifications
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Ce navigateur ne permet pas les notifications. Utilisez Chrome (Android) ou Safari (iPhone).
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
