"use client"

import { useState } from "react"
import Link from "next/link"
import AuthLayout from "@/components/auth/AuthLayout"
import { Field, Input, Alert, Spinner } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { Mail, ArrowLeft } from "lucide-react"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [resetUrl, setResetUrl] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    setMessage("")
    // Call Supabase reset password API
    try {
      const normalizedEmail = email.trim().toLowerCase()
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail })
      })
      const data = await res.json()
      if (data.success) {
        setMessage(data.message || "Arahan reset kata laluan telah dihantar ke email anda.")
        if (data.resetUrl) setResetUrl(data.resetUrl)
      } else {
        setError(data.message || "Ralat berlaku. Sila cuba lagi.")
      }
    } catch (err) {
      setError("Ralat pelayan. Sila cuba lagi.")
    }
    setLoading(false)
  }

  return (
    <AuthLayout title="Lupa kata laluan" subtitle="Masukkan emel akaun anda. Kami akan hantar pautan untuk menetapkan kata laluan baharu.">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {message && <Alert tone="ok">{message}</Alert>}
        {error && <Alert tone="bad">{error}</Alert>}
        {resetUrl && (
          <Alert tone="info" title="Pautan reset kata laluan">
            <a href={resetUrl} className="break-all underline">{resetUrl}</a>
          </Alert>
        )}

        <Field label="Emel" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="nama@moe.gov.my"
            icon={<Mail />}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? (<><Spinner /> Memproses…</>) : "Hantar pautan reset"}
        </Button>

        <Link href="/login" className="inline-flex items-center gap-1.5 self-start text-[0.875rem] font-medium text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" /> Kembali ke log masuk
        </Link>
      </form>
    </AuthLayout>
  )
}
