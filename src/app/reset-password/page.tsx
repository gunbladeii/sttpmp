"use client"

import { useState, useEffect, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import AuthLayout from "@/components/auth/AuthLayout"
import { Field, PasswordInput, Alert, Spinner } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { Lock, ArrowLeft } from "lucide-react"

function ResetPasswordForm() {
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token')

  useEffect(() => {
    // Check if token is present
    if (!token) {
      setError("Link reset kata laluan tidak sah atau telah tamat tempoh.")
    }
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    setMessage("")

    // Validation
    if (password.length < 8) {
      setError("Kata laluan mestilah sekurang-kurangnya 8 aksara")
      setLoading(false)
      return
    }

    if (password !== confirmPassword) {
      setError("Kata laluan tidak sepadan")
      setLoading(false)
      return
    }

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      })

      const data = await res.json()

      if (data.success) {
        setMessage("Kata laluan berjaya dikemaskini! Mengalihkan ke halaman log masuk...")
        setTimeout(() => {
          router.push("/login")
        }, 2000)
      } else {
        setError(data.message || "Ralat berlaku")
      }

    } catch {
      setError("Ralat pelayan. Sila cuba lagi.")
    }
    setLoading(false)
  }

  return (
    <AuthLayout title="Tetapkan kata laluan baharu" subtitle="Minimum 8 aksara. Gunakan kata laluan yang tidak dipakai di sistem lain.">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="bad">{error}</Alert>}
        {message && <Alert tone="ok">{message}</Alert>}

        <Field label="Kata laluan baharu" htmlFor="password">
          <PasswordInput
            id="password"
            name="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 aksara"
            icon={<Lock />}
          />
        </Field>
        <Field label="Sahkan kata laluan" htmlFor="confirmPassword">
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Taip semula kata laluan"
            icon={<Lock />}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={loading || !token}>
          {loading ? (<><Spinner /> Mengemas kini…</>) : "Kemas kini kata laluan"}
        </Button>

        <Link href="/login" className="inline-flex items-center gap-1.5 self-start text-[0.875rem] font-medium text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" /> Kembali ke log masuk
        </Link>
      </form>
    </AuthLayout>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-ink-muted">
          <Spinner className="size-6" />
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  )
}
