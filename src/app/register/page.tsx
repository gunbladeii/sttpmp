'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/hooks/useAuthSimple'
import { RegisterData } from '@/types'
import AuthLayout from '@/components/auth/AuthLayout'
import { Field, Input, PasswordInput, Select, Alert, Spinner } from '@/components/ui/field'
import { Button, buttonVariants } from '@/components/ui/button'
import { Mail, User as UserIcon, Lock } from 'lucide-react'

export default function RegisterPage() {
  const router = useRouter()
  const { register, loading, error, clearError } = useAuth()
  
  const [formData, setFormData] = useState<RegisterData>({
    email: '',
    name: '',
    password: '',
    confirmPassword: '',
    department_id: undefined,
    jpn_id: undefined
  })
  
  const [requestedRole, setRequestedRole] = useState<string>('')

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
    
    if (error) clearError()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (isSubmitting) return
    
    setIsSubmitting(true)
    
    // Include requestedRole in registration data
    const registrationData = {
      ...formData,
      requestedRole
    }
    
    const result = await register(registrationData)
    
    if (result.success) {
      setSuccess(true)
    }
    
    setIsSubmitting(false)
  }

  const ROLE_NAMES: Record<string, string> = {
    penyelaras_bahagian: 'Penyelaras Bahagian',
    penyelaras_jpn: 'Penyelaras JPN',
    penyelaras_jnn: 'Penyelaras JNN',
    peneraju_pemeriksaan: 'Peneraju Sektor (JNIP)',
  }

  if (success) {
    return (
      <AuthLayout title="Pendaftaran dihantar" subtitle="Akaun anda menunggu kelulusan pentadbir sistem.">
        <div className="flex flex-col gap-4">
          <Alert tone="ok" title="Permohonan diterima">
            Anda akan menerima emel pemberitahuan setelah akaun diluluskan.
          </Alert>

          <dl className="divide-y divide-line rounded-xl border border-line bg-panel text-[0.875rem]">
            <div className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-ink-muted">Emel</dt>
              <dd className="truncate font-medium text-ink">{formData.email}</dd>
            </div>
            <div className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-ink-muted">Nama</dt>
              <dd className="truncate text-right font-medium text-ink">{formData.name}</dd>
            </div>
            {requestedRole && (
              <div className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-ink-muted">Peranan dipohon</dt>
                <dd className="font-medium text-ink">{ROLE_NAMES[requestedRole] ?? requestedRole}</dd>
              </div>
            )}
          </dl>

          <div className="rounded-xl border border-line bg-sunken px-4 py-3 text-[0.8125rem] text-ink-muted">
            <p className="mb-1.5 font-semibold text-ink">Langkah seterusnya</p>
            <ol className="list-decimal space-y-1 pl-4">
              <li>Pentadbir menyemak permohonan anda.</li>
              <li>Anda menerima emel setelah akaun diluluskan.</li>
              <li>Log masuk dengan emel dan kata laluan yang didaftarkan.</li>
            </ol>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" className="flex-1" onClick={() => router.push('/login')}>Pergi ke log masuk</Button>
            <Link href="/" className={buttonVariants({ variant: 'secondary', size: 'lg', className: 'flex-1' })}>Laman utama</Link>
          </div>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Mohon pendaftaran" subtitle="Daftar akaun STRiKe menggunakan emel rasmi anda." wide>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <Alert tone="bad">
            {error.split('\n').map((line, index) => (
              <div key={index}>{line}</div>
            ))}
          </Alert>
        )}

        <Field label="Emel" htmlFor="email" hint="Hanya emel @moe.gov.my, @ipgm.edu.my atau @iab.moe.gov.my dibenarkan.">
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

        <Field label="Nama penuh" htmlFor="name">
          <Input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="name"
            value={formData.name}
            onChange={handleInputChange}
            placeholder="Nama penuh seperti dalam rekod"
            icon={<UserIcon />}
          />
        </Field>

        <Field label="Peranan dipohon" htmlFor="requestedRole" hint="Untuk rujukan pentadbir semasa meluluskan akaun.">
          <Select id="requestedRole" name="requestedRole" required value={requestedRole} onChange={(e) => setRequestedRole(e.target.value)}>
            <option value="">Pilih peranan</option>
            <option value="penyelaras_bahagian">Penyelaras Bahagian</option>
            <option value="penyelaras_jpn">Penyelaras JPN</option>
            <option value="penyelaras_jnn">Penyelaras JNN</option>
            <option value="peneraju_pemeriksaan">Peneraju Sektor (JNIP)</option>
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kata laluan" htmlFor="password">
            <PasswordInput
              id="password"
              name="password"
              required
              autoComplete="new-password"
              value={formData.password}
              onChange={handleInputChange}
              placeholder="Kata laluan"
              icon={<Lock />}
            />
          </Field>
          <Field label="Sahkan kata laluan" htmlFor="confirmPassword">
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              required
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={handleInputChange}
              placeholder="Taip semula"
              icon={<Lock />}
            />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-ink-muted">Minimum 8 aksara, dengan huruf besar, huruf kecil, nombor dan simbol.</p>

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={isSubmitting || loading}>
          {isSubmitting ? (
            <>
              <Spinner /> Menghantar permohonan…
            </>
          ) : (
            'Daftar akaun'
          )}
        </Button>

        <div className="border-t border-line pt-4 text-[0.875rem] text-ink-muted">
          Sudah ada akaun?{' '}
          <Link href="/login" className="font-semibold text-brand-ink hover:underline">
            Log masuk
          </Link>
        </div>
      </form>
    </AuthLayout>
  )
}
