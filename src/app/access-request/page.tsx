'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuthSimple'
import { useRouter } from 'next/navigation'
import AuthLayout from '@/components/auth/AuthLayout'
import { Alert, Spinner } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

export default function AccessRequestPage() {
  const { user, supabaseUser, error, requestAccess, loading } = useAuth()
  const [isRequesting, setIsRequesting] = useState(false)
  const [requestSent, setRequestSent] = useState(false)
  const [requestError, setRequestError] = useState('')
  const router = useRouter()

  useEffect(() => {
    // If user is already authenticated and has access, redirect to dashboard
    if (user) {
      router.push('/dashboard')
    }
  }, [user, router])

  const handleRequestAccess = async () => {
    if (!supabaseUser?.email || !supabaseUser?.user_metadata?.full_name) {
      setRequestError('Data pengguna tidak lengkap. Sila log masuk semula.')
      return
    }

    setIsRequesting(true)
    setRequestError('')

    const result = await requestAccess(
      supabaseUser.email,
      supabaseUser.user_metadata.full_name
    )

    if (result.success) {
      setRequestSent(true)
    } else {
      setRequestError(result.error || 'Ralat semasa menghantar permohonan')
    }

    setIsRequesting(false)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink-muted">
        <Spinner className="size-6" />
      </div>
    )
  }

  const details = (
    <dl className="divide-y divide-line rounded-xl border border-line bg-panel text-[0.875rem]">
      <div className="flex justify-between gap-4 px-4 py-3">
        <dt className="text-ink-muted">Emel</dt>
        <dd className="truncate font-medium text-ink">{supabaseUser?.email || 'Tidak tersedia'}</dd>
      </div>
      <div className="flex justify-between gap-4 px-4 py-3">
        <dt className="text-ink-muted">Nama</dt>
        <dd className="truncate text-right font-medium text-ink">{supabaseUser?.user_metadata?.full_name || 'Tidak tersedia'}</dd>
      </div>
    </dl>
  )

  if (requestSent) {
    return (
      <AuthLayout title="Permohonan dihantar" subtitle="Permohonan capaian anda telah dihantar kepada pentadbir sistem.">
        <div className="flex flex-col gap-4">
          <Alert tone="info" title="Menunggu kelulusan pentadbir">
            Anda akan menerima notifikasi melalui emel apabila akaun diluluskan.
          </Alert>
          {details}
          <Button size="lg" className="w-full" onClick={() => router.push('/login')}>Kembali ke log masuk</Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Capaian belum diberi" subtitle="Akaun anda belum didaftarkan atau belum diluluskan dalam STRiKe.">
      <div className="flex flex-col gap-4">
        {error && <Alert tone="bad">{error}</Alert>}
        {details}
        <p className="text-[0.875rem] text-ink-muted">
          Hantar permohonan kepada pentadbir sistem untuk mendapat capaian ke STRiKe.
        </p>
        {requestError && <Alert tone="bad">{requestError}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="lg" className="flex-1" onClick={handleRequestAccess} disabled={isRequesting || !supabaseUser?.email}>
            {isRequesting ? (<><Spinner /> Menghantar…</>) : 'Hantar permohonan capaian'}
          </Button>
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => router.push('/login')}>Kembali ke log masuk</Button>
        </div>
      </div>
    </AuthLayout>
  )
}
