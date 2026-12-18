'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/hooks/useAuthSimple'
import { LoginCredentials } from '@/types'
import AuthLayout from '@/components/auth/AuthLayout'
import { Field, Input, PasswordInput, Alert, Spinner } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { Mail, Lock, ShieldCheck } from 'lucide-react'
import Script from 'next/script'

// Declare grecaptcha for TypeScript
declare global {
  interface Window {
    grecaptcha: {
      ready: (callback: () => void) => void
      execute: (siteKey: string, options: { action: string }) => Promise<string>
    }
  }
}

export default function LoginPage() {
  const router = useRouter()
  const { login, loading, error, clearError } = useAuth()
  
  const [formData, setFormData] = useState<LoginCredentials>({
    email: '',
    password: ''
  })
  
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [recaptchaReady, setRecaptchaReady] = useState(false)
  const [recaptchaError, setRecaptchaError] = useState('')

  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || ''

  // Wait for reCAPTCHA to load (skip if no siteKey configured)
  useEffect(() => {
    if (!siteKey) {
      setRecaptchaReady(true)
      return
    }
    if (typeof window !== 'undefined' && window.grecaptcha) {
      window.grecaptcha.ready(() => {
        setRecaptchaReady(true)
      })
    }
  }, [])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
    
    if (error) clearError()
    if (recaptchaError) setRecaptchaError('')
  }

  const verifyRecaptcha = async (): Promise<boolean> => {
    if (!recaptchaReady) {
      setRecaptchaError('Sistem keselamatan belum siap. Sila cuba lagi.')
      return false
    }

    try {
      // Skip reCAPTCHA if siteKey not configured (API has fallback)
      const token = siteKey
        ? await window.grecaptcha.execute(siteKey, { action: 'login' })
        : 'bypass'
      
      // Verify token with our API
      const response = await fetch('/api/verify-recaptcha', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token }),
      })

      const data = await response.json()

      if (!data.success) {
        setRecaptchaError(data.message || 'Verifikasi keselamatan gagal')
        return false
      }

      return true
    } catch (error) {
      console.error('reCAPTCHA error:', error)
      setRecaptchaError('Ralat semasa verifikasi keselamatan')
      return false
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (isSubmitting) return
    
    setIsSubmitting(true)
    setRecaptchaError('')

    // Verify reCAPTCHA first
    const isHuman = await verifyRecaptcha()
    
    if (!isHuman) {
      setIsSubmitting(false)
      return
    }
    
    const result = await login(formData)
    
    if (result.success) {
      router.push('/dashboard')
    }
    
    setIsSubmitting(false)
  }

  return (
    <>
      {/* Load reCAPTCHA script only when siteKey is configured */}
      {siteKey && (
        <Script
          src={`https://www.google.com/recaptcha/api.js?render=${siteKey}`}
          strategy="lazyOnload"
          onLoad={() => {
            if (window.grecaptcha) {
              window.grecaptcha.ready(() => {
                setRecaptchaReady(true)
              })
            }
          }}
        />
      )}

      <AuthLayout title="Log masuk" subtitle="Gunakan emel rasmi yang telah diluluskan oleh pentadbir.">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate={false}>
          {error && <Alert tone="bad">{error}</Alert>}
          {recaptchaError && <Alert tone="warn">{recaptchaError}</Alert>}

          <Field label="Emel" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={formData.email}
              onChange={handleInputChange}
              placeholder="nama@moe.gov.my"
              icon={<Mail />}
            />
          </Field>

          <Field
            label="Kata laluan"
            htmlFor="password"
            aside={
              <Link href="/forgot-password" className="text-[0.8125rem] font-medium text-brand-ink hover:underline">
                Lupa kata laluan?
              </Link>
            }
          >
            <PasswordInput
              id="password"
              name="password"
              required
              autoComplete="current-password"
              value={formData.password}
              onChange={handleInputChange}
              placeholder="Masukkan kata laluan"
              icon={<Lock />}
            />
          </Field>

          <Button type="submit" size="lg" className="mt-1 w-full" disabled={isSubmitting || loading}>
            {isSubmitting ? (
              <>
                <Spinner /> Sedang log masuk…
              </>
            ) : (
              'Log masuk'
            )}
          </Button>

          <p className="flex items-start gap-2 text-xs text-ink-muted">
            {recaptchaReady ? (
              <ShieldCheck className="mt-px size-3.5 shrink-0 text-ok" aria-hidden="true" />
            ) : (
              <Spinner className="mt-px size-3.5 shrink-0" />
            )}
            <span>
              {recaptchaReady ? 'Dilindungi reCAPTCHA' : 'Memuatkan sistem keselamatan…'} · hanya emel @moe.gov.my, @ipgm.edu.my
              dan @iab.moe.gov.my yang telah diluluskan dan aktif.
            </span>
          </p>

          <div className="mt-2 border-t border-line pt-4 text-[0.875rem] text-ink-muted">
            Belum ada akaun?{' '}
            <Link href="/register" className="font-semibold text-brand-ink hover:underline">
              Mohon pendaftaran
            </Link>
            <span className="mt-1 block text-xs">Akaun baharu perlu diluluskan oleh pentadbir sebelum boleh log masuk.</span>
          </div>

          <p className="text-[11px] leading-relaxed text-ink-faint">
            Laman ini dilindungi oleh reCAPTCHA dan tertakluk kepada{' '}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">
              Dasar Privasi
            </a>{' '}
            dan{' '}
            <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink-muted">
              Terma Perkhidmatan
            </a>{' '}
            Google.
          </p>
        </form>
      </AuthLayout>
    </>
  )
}
