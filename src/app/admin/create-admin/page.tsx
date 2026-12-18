'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuthSimple'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Field, Input, PasswordInput, Select, Spinner } from '@/components/ui/field'
import { PageContainer, PageHeader } from '@/components/ui/page'

// Type definitions
interface Department {
  id: string
  name: string
  code: string
}

interface JPN {
  id: string
  name: string
  state: string
}

// Sector options
const sectorOptions = [
  { value: 'SDP', label: 'SDP - Sektor Dasar dan Perancangan' },
  { value: 'SDTM', label: 'SDTM - Sektor Data dan Teknologi Maklumat' },
  { value: 'SSJK', label: 'SSJK - Sektor Standard dan Jaminan Kualiti' },
  { value: 'SPK', label: 'SPK - Sektor Penaziran Kurikulum' },
  { value: 'SPHEMK', label: 'SPHEMK - Sektor Penaziran Hal Ehwal Murid & Kokurikulum' },
  { value: 'SPIP', label: 'SPIP - Sektor Penaziran Institusi Pendidikan' }
]

export default function CreateAdminPage() {
  const router = useRouter()
  const { user } = useAuth()
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'admin',
    department_id: '',
    jpn_id: '',
    sector: ''
  })
  const [departments, setDepartments] = useState<Department[]>([])
  const [jpnList, setJpnList] = useState<JPN[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Fetch departments and JPN data
  useEffect(() => {
    fetchDepartments()
    fetchJPN()
  }, [])

  const fetchDepartments = async () => {
    const { data, error } = await supabase
      .from('departments')
      .select('id, name, code')
      .order('name')

    if (!error) {
      setDepartments(data || [])
    }
  }

  const fetchJPN = async () => {
    const { data, error } = await supabase
      .from('jpn')
      .select('id, name, state')
      .order('name')

    if (!error) {
      setJpnList(data || [])
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => {
      const updated = {
        ...prev,
        [name]: value
      }
      
      // Reset dependent fields when role changes
      if (name === 'role') {
        updated.department_id = ''
        updated.jpn_id = ''
        updated.sector = ''
      }
      
      return updated
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    // Validate passwords match
    if (formData.password !== formData.confirmPassword) {
      setError('Kata laluan tidak sepadan')
      return
    }

    // Validate password strength
    if (formData.password.length < 6) {
      setError('Kata laluan mestilah sekurang-kurangnya 6 aksara')
      return
    }

    setIsLoading(true)

    try {
      const response = await fetch('/api/admin/create-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': user?.email || ''
        },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          password: formData.password,
          role: formData.role,
          department_id: formData.department_id || null,
          jpn_id: formData.jpn_id || null,
          sector: formData.sector || null
        }),
      })

      const result = await response.json()

      if (response.ok) {
        setSuccess('Pengguna admin berjaya dicipta!')
        setFormData({
          name: '',
          email: '',
          password: '',
          confirmPassword: '',
          role: 'admin',
          department_id: '',
          jpn_id: '',
          sector: ''
        })
      } else {
        setError(result.error || 'Gagal mencipta pengguna admin')
      }
    } catch (err) {
      setError('Ralat semasa mencipta pengguna admin')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Cipta pengguna" description="Tambah pengguna baharu (termasuk admin) terus ke dalam sistem." />

      <Card>
        <CardHeader title="Maklumat pengguna" />
        <CardBody>
          {error && <Alert tone="bad" className="mb-4">{error}</Alert>}
          {success && <Alert tone="ok" className="mb-4">{success}</Alert>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Nama penuh" htmlFor="ca-name">
              <Input id="ca-name" type="text" name="name" value={formData.name} onChange={handleInputChange} required placeholder="Masukkan nama penuh" />
            </Field>

            <Field label="Alamat emel" htmlFor="ca-email">
              <Input id="ca-email" type="email" name="email" value={formData.email} onChange={handleInputChange} required placeholder="contoh@moe.gov.my atau contoh@iab.moe.gov.my" />
            </Field>

            <Field label="Peranan" htmlFor="ca-role">
              <Select id="ca-role" name="role" value={formData.role} onChange={handleInputChange}>
                <option value="admin">Admin</option>
                <option value="peneraju_pemeriksaan">Peneraju Pemeriksaan</option>
                <option value="penyelaras_bahagian">Penyelaras Bahagian</option>
                <option value="penyelaras_jpn">Penyelaras JPN</option>
                <option value="pemantau">Pemantau</option>
              </Select>
            </Field>

            {/* Dynamic dropdown based on role */}
            {formData.role === 'penyelaras_bahagian' && (
              <Field label="Bahagian" htmlFor="ca-dept">
                <Select id="ca-dept" name="department_id" value={formData.department_id} onChange={handleInputChange} required>
                  <option value="">Pilih Bahagian</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.id}>{dept.name} ({dept.code})</option>
                  ))}
                </Select>
              </Field>
            )}

            {formData.role === 'penyelaras_jpn' && (
              <Field label="JPN" htmlFor="ca-jpn">
                <Select id="ca-jpn" name="jpn_id" value={formData.jpn_id} onChange={handleInputChange} required>
                  <option value="">Pilih JPN</option>
                  {jpnList.map(jpn => (
                    <option key={jpn.id} value={jpn.id}>{jpn.name} ({jpn.state})</option>
                  ))}
                </Select>
              </Field>
            )}

            {formData.role === 'peneraju_pemeriksaan' && (
              <Field label="Sektor" htmlFor="ca-sector">
                <Select id="ca-sector" name="sector" value={formData.sector} onChange={handleInputChange} required>
                  <option value="">Pilih Sektor</option>
                  {sectorOptions.map(sector => (
                    <option key={sector.value} value={sector.value}>{sector.label}</option>
                  ))}
                </Select>
              </Field>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Kata laluan" htmlFor="ca-pw" hint="Minimum 6 aksara">
                <PasswordInput id="ca-pw" name="password" value={formData.password} onChange={handleInputChange} required autoComplete="new-password" />
              </Field>
              <Field label="Sahkan kata laluan" htmlFor="ca-pw2">
                <PasswordInput id="ca-pw2" name="confirmPassword" value={formData.confirmPassword} onChange={handleInputChange} required autoComplete="new-password" placeholder="Ulang kata laluan" />
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={() => router.back()}>Batal</Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? <><Spinner /> Mencipta…</> : 'Cipta pengguna'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </PageContainer>
  )
}