'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import { supabase } from '@/lib/supabase'
import { Check, ShieldPlus, UserCheck, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Field, Select, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { StatTile } from '@/components/ui/stat-tile'

interface RegistrationRequest {
  id: string
  email: string
  name: string
  requested_role?: string | null
  department_name?: string
  jpn_name?: string
  department_id?: string
  jpn_id?: string
  requested_at: string
  days_waiting: number
}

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

const roleOptions = [
  { value: 'pemantau', label: 'Pemantau' },
  { value: 'penyelaras_bahagian', label: 'Penyelaras Bahagian' },
  { value: 'penyelaras_jpn', label: 'Penyelaras JPN' },
  { value: 'penyelaras_jnn', label: 'Penyelaras JNN (Read-Only)' },
  { value: 'peneraju_pemeriksaan', label: 'Peneraju Pemeriksaan' },
  { value: 'admin', label: 'Admin' }
]

const sectorOptions = [
  { value: 'SDP', label: 'SDP - Sektor Dasar dan Perancangan' },
  { value: 'SDTM', label: 'SDTM - Sektor Data dan Teknologi Maklumat' },
  { value: 'SSJK', label: 'SSJK - Sektor Standard dan Jaminan Kualiti' },
  { value: 'SPK', label: 'SPK - Sektor Penaziran Kurikulum' },
  { value: 'SPHEMK', label: 'SPHEMK - Sektor Penaziran Hal Ehwal Murid & Kokurikulum' },
  { value: 'SPIP', label: 'SPIP - Sektor Penaziran Institusi Pendidikan' }
]

export default function AdminManagementPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [registrations, setRegistrations] = useState<RegistrationRequest[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [jpnList, setJpnList] = useState<JPN[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedRequest, setSelectedRequest] = useState<RegistrationRequest | null>(null)
  const [selectedRole, setSelectedRole] = useState('')
  const [selectedSector, setSelectedSector] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')
  const [selectedJPN, setSelectedJPN] = useState('')
  const [isApproving, setIsApproving] = useState(false)

  // Check if user is admin
  useEffect(() => {
    if (!loading && (!user || user.role !== 'admin')) {
      router.push('/dashboard')
      return
    }
  }, [user, loading, router])

  // Fetch all data
  useEffect(() => {
    const fetchAllData = async () => {
      try {
        setIsLoading(true)
        await Promise.all([
          fetchRegistrations(),
          fetchDepartments(),
          fetchJPN()
        ])
      } catch (error) {
        console.error('Error fetching data:', error)
        setError('Ralat memuat data')
      } finally {
        setIsLoading(false)
      }
    }

    if (user?.role === 'admin') {
      fetchAllData()
    }
  }, [user])

  const fetchRegistrations = async () => {
    try {
      if (!user?.email) {
        setError('Tiada emel pengguna tersedia')
        return
      }
      
      const response = await fetch('/api/admin/registrations', {
        headers: {
          'x-user-email': user.email
        }
      })
      
      if (response.ok) {
        const data = await response.json()
        setRegistrations(data)
      } else {
        const errorData = await response.json()
        setError(errorData.error || 'Gagal memuatkan pendaftaran')
      }
    } catch (error) {
      console.error(error)
      setError('Ralat semasa memuatkan pendaftaran')
    }
  }

  const fetchDepartments = async () => {
    const { data, error } = await supabase
      .from('departments')
      .select('id, name, code')
      .order('name')

    if (error) {
      console.error('Error fetching departments:', error)
    } else {
      setDepartments(data || [])
    }
  }

  const fetchJPN = async () => {
    const { data, error } = await supabase
      .from('jpn')
      .select('id, name, state')
      .order('name')

    if (error) {
      console.error('Error fetching JPN:', error)
    } else {
      setJpnList(data || [])
    }
  }

  const handleOpenApprovalModal = (registration: RegistrationRequest) => {
    setSelectedRequest(registration)
    setSelectedRole('')
    setSelectedSector('')
    // Pre-fill if user already selected department/JPN during registration
    setSelectedDepartment(registration.department_id || '')
    setSelectedJPN(registration.jpn_id || '')
  }

  const handleCloseApprovalModal = () => {
    setSelectedRequest(null)
    setSelectedRole('')
    setSelectedSector('')
    setSelectedDepartment('')
    setSelectedJPN('')
  }

  const handleConfirmApproval = async () => {
    if (!selectedRequest || !user?.email || !selectedRole) return

    try {
      setIsApproving(true)

      // Prepare data based on role
      const approvalData: any = {
        requestId: selectedRequest.id,
        assignedRole: selectedRole,
        sector: null,
        department_id: null,
        jpn_id: null
      }

      // Set appropriate fields based on role
      if (selectedRole === 'peneraju_pemeriksaan') {
        approvalData.sector = selectedSector || null
      } else if (selectedRole === 'penyelaras_bahagian') {
        approvalData.department_id = selectedDepartment || null
      } else if (selectedRole === 'penyelaras_jpn' || selectedRole === 'penyelaras_jnn') {
        approvalData.jpn_id = selectedJPN || null
      }

      const response = await fetch('/api/admin/approve-registration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': user.email
        },
        body: JSON.stringify(approvalData),
      })

      if (response.ok) {
        // Remove from list
        setRegistrations(prev => prev.filter(reg => reg.id !== selectedRequest.id))
        handleCloseApprovalModal()
        alert('Pendaftaran berjaya diluluskan!')
      } else {
        const error = await response.json()
        setError(error.error || 'Gagal meluluskan pendaftaran')
      }
    } catch (error) {
      console.error(error)
      setError('Ralat semasa meluluskan pendaftaran')
    } finally {
      setIsApproving(false)
    }
  }

  const handleReject = async (requestId: string, reason: string = 'Pendaftaran ditolak oleh pentadbir') => {
    try {
      if (!user?.email) {
        setError('Tiada emel pengguna tersedia')
        return
      }

      const response = await fetch('/api/admin/reject-registration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': user.email
        },
        body: JSON.stringify({ requestId, reason }),
      })

      if (response.ok) {
        // Remove from list
        setRegistrations(prev => prev.filter(reg => reg.id !== requestId))
      } else {
        const error = await response.json()
        setError(error.error || 'Gagal menolak pendaftaran')
      }
    } catch (error) {
      console.error(error)
      setError('Ralat semasa menolak pendaftaran')
    }
  }

  if (loading || isLoading) {
    return (
      <PageContainer>
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-2 h-4 w-80" />
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[92px] rounded-xl" />)}
        </div>
        <Skeleton className="mt-6 h-64 rounded-xl" />
        <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted"><Spinner /> Memuatkan panel pentadbir…</p>
      </PageContainer>
    )
  }

  if (!user || user.role !== 'admin') {
    return null
  }

  const maxWaiting = registrations.length > 0 ? Math.max(...registrations.map(r => r.days_waiting)) : 0

  return (
    <PageContainer>
      <PageHeader
        title="Pengurusan pengguna"
        description="Urusan pendaftaran pengguna dan akses sistem."
        actions={
          <>
            <Button variant="secondary" onClick={() => router.push('/admin/create-admin')}>
              <ShieldPlus aria-hidden="true" /> Cipta admin
            </Button>
            <Button onClick={() => router.push('/admin/users')}>
              <Users aria-hidden="true" /> Urus semua pengguna
            </Button>
          </>
        }
      />

      {error && <Alert tone="bad" className="mb-4">{error}</Alert>}

      {/* Statistics Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Pendaftaran tertunda" value={registrations.length} tone="brand" />
        <StatTile label="Tempoh menunggu terlama" value={maxWaiting} aside="hari" tone={maxWaiting > 7 ? 'bad' : maxWaiting > 3 ? 'warn' : 'ok'} />
        <StatTile
          label="Domain dibenarkan"
          value={registrations.filter(r => r.email.includes('@moe.gov.my') || r.email.includes('@ipgm.edu.my') || r.email.includes('@iab.moe.gov.my')).length}
          tone="ok"
        />
        <StatTile label="Ada Bahagian/JPN" value={registrations.filter(r => r.department_name || r.jpn_name).length} />
      </div>

      {/* Pending Registrations Table */}
      <Card>
        <CardHeader title="Pendaftaran pengguna tertunda" description="Luluskan dengan menetapkan peranan dan unit, atau tolak permohonan." />
        {registrations.length === 0 ? (
          <CardBody>
            <EmptyState icon={<UserCheck />} title="Tiada pendaftaran tertunda" description="Semua pendaftaran pengguna telah diuruskan." />
          </CardBody>
        ) : (
          <div className="overflow-x-auto border-t border-line">
            <table className="min-w-full text-[0.875rem]">
              <thead className="bg-sunken/60 text-left text-xs font-medium uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-5 py-3">Pengguna</th>
                  <th className="px-5 py-3">Organisasi</th>
                  <th className="px-5 py-3">Menunggu</th>
                  <th className="px-5 py-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {registrations.map((registration) => (
                  <tr key={registration.id} className="transition-colors hover:bg-sunken/50">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{registration.name}</div>
                      <div className="text-[0.8125rem] text-ink-muted">{registration.email}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-ink">{registration.department_name || registration.jpn_name || 'Tiada organisasi'}</div>
                      <div className="text-[0.8125rem] text-ink-muted">
                        {registration.department_name ? 'Bahagian' : registration.jpn_name ? 'JPN' : 'Individu'}
                        {registration.requested_role && <> · dimohon: <span className="text-brand-ink">{registration.requested_role.replace(/_/g, ' ')}</span></>}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge tone={registration.days_waiting > 7 ? 'bad' : registration.days_waiting > 3 ? 'warn' : 'ok'} className="tabular">
                        {registration.days_waiting} hari
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => handleOpenApprovalModal(registration)}>
                          <Check aria-hidden="true" /> Luluskan
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleReject(registration.id)}>
                          Tolak
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Approval Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="approve-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !isApproving && handleCloseApprovalModal()} />
          <div className="relative w-full max-w-xl rounded-2xl border border-line bg-raised p-6 shadow-2xl">
            <h3 id="approve-title" className="text-lg font-semibold text-ink">Luluskan pendaftaran</h3>

            {/* User Info */}
            <div className="mt-4 rounded-lg border border-line bg-sunken p-4">
              <p className="font-medium text-ink">{selectedRequest.name}</p>
              <p className="text-[0.8125rem] text-ink-muted">{selectedRequest.email}</p>
              {(selectedRequest.department_name || selectedRequest.jpn_name) && (
                <p className="mt-1.5 text-[0.8125rem] text-ink">{selectedRequest.department_name || selectedRequest.jpn_name}</p>
              )}
            </div>

            <div className="mt-5 space-y-4">
              {/* Role Selection */}
              <Field label={<>Peranan <span className="text-bad-ink">*</span></>} htmlFor="approve-role">
                <Select
                  id="approve-role"
                  value={selectedRole}
                  onChange={(e) => {
                    setSelectedRole(e.target.value)
                    // Reset other fields when role changes
                    setSelectedSector('')
                    setSelectedDepartment('')
                    setSelectedJPN('')
                  }}
                >
                  <option value="">Pilih Peranan</option>
                  {roleOptions.map(role => (
                    <option key={role.value} value={role.value}>{role.label}</option>
                  ))}
                </Select>
              </Field>

              {/* Sector Selection for Peneraju */}
              {selectedRole === 'peneraju_pemeriksaan' && (
                <Field label={<>Sektor <span className="text-bad-ink">*</span></>} htmlFor="approve-sector">
                  <Select id="approve-sector" value={selectedSector} onChange={(e) => setSelectedSector(e.target.value)}>
                    <option value="">Pilih Sektor</option>
                    {sectorOptions.map(sector => (
                      <option key={sector.value} value={sector.value}>{sector.label}</option>
                    ))}
                  </Select>
                </Field>
              )}

              {/* Department Selection for Penyelaras Bahagian */}
              {selectedRole === 'penyelaras_bahagian' && (
                <Field label={<>Bahagian <span className="text-bad-ink">*</span></>} htmlFor="approve-dept">
                  <Select id="approve-dept" value={selectedDepartment} onChange={(e) => setSelectedDepartment(e.target.value)}>
                    <option value="">Pilih Bahagian</option>
                    {departments.map(dept => (
                      <option key={dept.id} value={dept.id}>{dept.name} ({dept.code})</option>
                    ))}
                  </Select>
                </Field>
              )}

              {/* JPN Selection for Penyelaras JPN and Penyelaras JNN */}
              {(selectedRole === 'penyelaras_jpn' || selectedRole === 'penyelaras_jnn') && (
                <Field
                  label={<>JPN <span className="text-bad-ink">*</span></>}
                  htmlFor="approve-jpn"
                  hint={selectedRole === 'penyelaras_jnn' ? 'Penyelaras JNN mempunyai akses lihat sahaja (read-only).' : undefined}
                >
                  <Select id="approve-jpn" value={selectedJPN} onChange={(e) => setSelectedJPN(e.target.value)}>
                    <option value="">Pilih JPN</option>
                    {jpnList.map(jpn => (
                      <option key={jpn.id} value={jpn.id}>{jpn.name} ({jpn.state})</option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={handleCloseApprovalModal} disabled={isApproving}>
                Batal
              </Button>
              <Button
                onClick={handleConfirmApproval}
                disabled={isApproving || !selectedRole ||
                  (selectedRole === 'peneraju_pemeriksaan' && !selectedSector) ||
                  (selectedRole === 'penyelaras_bahagian' && !selectedDepartment) ||
                  ((selectedRole === 'penyelaras_jpn' || selectedRole === 'penyelaras_jnn') && !selectedJPN)
                }
              >
                {isApproving ? <><Spinner /> Meluluskan…</> : <><Check aria-hidden="true" /> Sahkan &amp; luluskan</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}
