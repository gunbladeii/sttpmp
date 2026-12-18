'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import { supabase } from '@/lib/supabase'
import { Ban, CircleCheck, Copy, KeyRound, Pencil, Search, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, Field, Input, Select, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { Pager } from '@/components/syor/syor-ui'

interface User {
  id: string
  email: string
  name: string
  role: string
  sector: string | null
  department_id: string | null
  jpn_id: string | null
  is_active: boolean
  is_approved: boolean
  requested_role: string | null
  created_at: string
  department?: {
    id: string
    name: string
    code: string
  }
  jpn?: {
    id: string
    name: string
    state: string
  }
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

const getRoleLabel = (role: string) => {
  const roleOption = roleOptions.find(r => r.value === role)
  return roleOption ? roleOption.label : role
}

const getSectorLabel = (sector: string | null) => {
  if (!sector) return 'Tidak ditetapkan'
  const sectorOption = sectorOptions.find(s => s.value === sector)
  return sectorOption ? sectorOption.label : sector
}

const getRoleColor = (role: string) => {
  switch (role) {
    case 'admin': return 'bg-bad-soft text-bad-ink border-bad/30'
    case 'peneraju_pemeriksaan': return 'bg-brand-soft text-brand-ink border-brand/30'
    case 'penyelaras_bahagian': return 'bg-brand-soft text-brand-ink border-brand/30'
    case 'penyelaras_jpn': return 'bg-ok-soft text-ok-ink border-ok/30'
    case 'penyelaras_jnn': return 'bg-brand-soft text-brand-ink border-brand/30'
    case 'pemantau': return 'bg-sunken text-ink border-line'
    default: return 'bg-sunken text-ink border-line'
  }
}

export default function AdminUsersPage() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [jpnList, setJpnList] = useState<JPN[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [formData, setFormData] = useState({
    role: '',
    sector: '',
    department_id: '',
    jpn_id: ''
  })
  const [isUpdating, setIsUpdating] = useState(false)
  const [isTogglingStatus, setIsTogglingStatus] = useState<string | null>(null) // Track which user is being toggled
  
  // Reset Password states
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null)
  const [isResettingPassword, setIsResettingPassword] = useState(false)
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  
  // Pagination and search states
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  // Check authentication and admin access
  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'admin')) {
      router.push('/dashboard')
    }
  }, [user, authLoading, router])

  useEffect(() => {
    if (user?.role === 'admin') {
      fetchAllData()
    }
  }, [user])

  const fetchAllData = async () => {
    try {
      setIsLoading(true)
      await Promise.all([
        fetchUsers(),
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

  const fetchUsers = async () => {
    const { data, error } = await supabase
      .from('users')
      .select(`
        *,
        department:department_id(id, name, code),
        jpn:jpn_id(id, name, state)
      `)
      .order('created_at', { ascending: false })

    if (error) throw error
    setUsers((data as unknown as User[]) || [])
  }

  const fetchDepartments = async () => {
    const { data, error } = await supabase
      .from('departments')
      .select('id, name, code')
      .order('name')

    if (error) throw error
    setDepartments(data || [])
  }

  const fetchJPN = async () => {
    const { data, error } = await supabase
      .from('jpn')
      .select('id, name, state')
      .order('name')

    if (error) throw error
    setJpnList(data || [])
  }



  const toggleUserStatus = async (userId: string, currentStatus: boolean) => {
    try {
      // Confirm action
      const action = !currentStatus ? 'mengaktifkan' : 'menyahaktifkan'
      if (!confirm(`Adakah anda pasti untuk ${action} pengguna ini?`)) {
        return
      }

      setIsTogglingStatus(userId) // Set loading state

      // Get current session
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        alert('Sila log masuk semula')
        return
      }

      // Call API to toggle status
      const response = await fetch('/api/admin/toggle-user-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          userId: userId,
          is_active: !currentStatus
        })
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Gagal mengemas kini status')
      }

      alert(result.message)
      await fetchUsers()
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      alert(`Ralat mengemas kini status pengguna: ${errorMessage}`)
      console.error('Toggle status error:', error)
    } finally {
      setIsTogglingStatus(null) // Clear loading state
    }
  }

  const handleEditUser = (userToEdit: User) => {
    setEditingUser(userToEdit)
    setFormData({
      role: userToEdit.role,
      sector: userToEdit.sector || '',
      department_id: userToEdit.department_id || '',
      jpn_id: userToEdit.jpn_id || ''
    })
  }

  const handleUpdateUser = async () => {
    if (!editingUser || !user?.email) return

    try {
      setIsUpdating(true)
      
      // Prepare update data based on role
      const updateData: any = { 
        userId: editingUser.id,
        newRole: formData.role,
        sector: null,
        department_id: null,
        jpn_id: null
      }

      // Set appropriate fields based on role
      if (formData.role === 'peneraju_pemeriksaan') {
        updateData.sector = formData.sector || null
      } else if (formData.role === 'penyelaras_bahagian') {
        updateData.department_id = formData.department_id || null
      } else if (formData.role === 'penyelaras_jpn' || formData.role === 'penyelaras_jnn') {
        updateData.jpn_id = formData.jpn_id || null
      }

      // Call API endpoint with admin access
      const response = await fetch('/api/admin/update-user-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-email': user.email
        },
        body: JSON.stringify(updateData)
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Gagal mengemas kini pengguna')
      }

      await fetchUsers()
      setEditingUser(null)
      setFormData({ role: '', sector: '', department_id: '', jpn_id: '' })
      alert('Role pengguna berjaya dikemas kini!')
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      alert(`Ralat mengemas kini pengguna: ${errorMessage}`)
    } finally {
      setIsUpdating(false)
    }
  }

  const handleCancelEdit = () => {
    setEditingUser(null)
    setFormData({ role: '', sector: '', department_id: '', jpn_id: '' })
  }

  const handleResetPassword = async (userToReset: User) => {
    const confirmed = confirm(
      `Adakah anda pasti ingin menetapkan semula kata laluan untuk ${userToReset.name}?\n\n` +
      `Kata laluan sementara baharu akan dijana dan dihantar ke ${userToReset.email}`
    )

    if (!confirmed) return

    try {
      setIsResettingPassword(true)
      setResetPasswordUser(userToReset)

      const response = await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ userId: userToReset.id })
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Gagal menetapkan semula kata laluan')
      }

      // Show temporary password in modal
      setTemporaryPassword(result.temporaryPassword)
      setShowPasswordModal(true)

    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      alert(`Ralat menetapkan semula kata laluan: ${errorMessage}`)
      setResetPasswordUser(null)
    } finally {
      setIsResettingPassword(false)
    }
  }

  const handleClosePasswordModal = () => {
    setShowPasswordModal(false)
    setTemporaryPassword(null)
    setResetPasswordUser(null)
  }

  const copyPasswordToClipboard = () => {
    if (temporaryPassword) {
      navigator.clipboard.writeText(temporaryPassword)
      alert('Kata laluan telah disalin ke clipboard!')
    }
  }

  // Filter and pagination logic
  const filteredUsers = users.filter(u => {
    if (!searchQuery.trim()) return true
    
    const query = searchQuery.toLowerCase()
    const matchesName = u.name.toLowerCase().includes(query)
    const matchesEmail = u.email.toLowerCase().includes(query)
    const matchesRole = getRoleLabel(u.role).toLowerCase().includes(query)
    const matchesDepartment = u.department?.name.toLowerCase().includes(query)
    const matchesJPN = u.jpn?.name.toLowerCase().includes(query)
    const matchesSector = u.sector?.toLowerCase().includes(query)
    
    return matchesName || matchesEmail || matchesRole || matchesDepartment || matchesJPN || matchesSector
  })

  // Calculate pagination
  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedUsers = filteredUsers.slice(startIndex, endIndex)

  // Reset to page 1 when search query changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  // Show loading if either auth is loading or data is loading
  if (authLoading || isLoading) {
    return (
      <PageContainer>
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-2 h-4 w-80" />
        <Skeleton className="mt-6 h-96 rounded-xl" />
        <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted">
          <Spinner /> {authLoading ? 'Mengesahkan pengguna…' : 'Memuatkan pengurusan pengguna…'}
        </p>
      </PageContainer>
    )
  }

  const roleTone = (role: string): 'bad' | 'brand' | 'ok' | 'neutral' =>
    role === 'admin' ? 'bad' : role === 'penyelaras_jpn' ? 'ok' : role === 'pemantau' ? 'neutral' : 'brand'
  const iconBtn = 'size-8'

  return (
    <PageContainer>
      <PageHeader
        title="Semua pengguna"
        description="Urus peranan, kata laluan dan status akaun pengguna STRiKe."
        meta={<Badge tone="neutral" className="tabular">{users.length} pengguna</Badge>}
      />

      {/* Users Table */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <p className="text-[0.8125rem] text-ink-muted tabular">
            Menunjukkan {paginatedUsers.length} daripada {filteredUsers.length} pengguna
            {searchQuery && ` (ditapis daripada ${users.length})`}
          </p>
          <Input
            aria-label="Cari pengguna"
            icon={<Search />}
            placeholder="Cari nama, emel, peranan, unit…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-10 w-full sm:w-96"
          />
        </div>
        <div className="overflow-x-auto border-t border-line">
          <table className="min-w-full text-[0.875rem]">
            <thead className="bg-sunken/60 text-left text-xs font-medium uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-5 py-3">#</th>
                <th className="px-5 py-3">Pengguna</th>
                <th className="px-5 py-3">Peranan</th>
                <th className="px-5 py-3">Sektor / Bahagian / JPN</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Tarikh daftar</th>
                <th className="px-5 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-5">
                    <EmptyState
                      icon={searchQuery ? <Search /> : <Users />}
                      title={searchQuery ? `Tiada pengguna dijumpai untuk "${searchQuery}"` : 'Tiada pengguna dalam sistem'}
                    />
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((user, index) => (
                  <tr key={user.id} className="transition-colors hover:bg-sunken/50">
                    <td className="tabular whitespace-nowrap px-5 py-3 text-ink-faint">{startIndex + index + 1}</td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="font-medium text-ink">{user.name}</div>
                      <div className="text-[0.8125rem] text-ink-muted">{user.email}</div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={roleTone(user.role)}>{getRoleLabel(user.role)}</Badge>
                        {!user.is_approved && user.requested_role && (
                          <Badge tone="warn">Mohon: {getRoleLabel(user.requested_role)}</Badge>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-ink">
                      {user.role === 'peneraju_pemeriksaan' && user.sector && getSectorLabel(user.sector)}
                      {user.role === 'penyelaras_bahagian' && user.department && user.department.name}
                      {(user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn') && user.jpn && (
                        <>
                          {user.jpn.name}
                          {user.role === 'penyelaras_jnn' && <span className="ml-2 text-xs text-ink-muted">(lihat sahaja)</span>}
                        </>
                      )}
                      {!user.sector && !user.department && !user.jpn && <span className="text-ink-faint">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <Badge tone={user.is_active && user.is_approved ? 'ok' : 'bad'} dot>
                        {user.is_active && user.is_approved ? 'Aktif' : 'Tidak aktif'}
                      </Badge>
                    </td>
                    <td className="tabular whitespace-nowrap px-5 py-3 text-ink-muted">
                      {new Date(user.created_at).toLocaleDateString('ms-MY')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex justify-end gap-1">
                        {/* Edit Role Icon */}
                        <Button variant="ghost" size="icon" className={iconBtn} onClick={() => handleEditUser(user)} title="Edit peranan" aria-label={`Edit peranan ${user.name}`}>
                          <Pencil aria-hidden="true" />
                        </Button>
                        {/* Reset Password Icon */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`${iconBtn} hover:bg-warn-soft hover:text-warn-ink`}
                          onClick={() => handleResetPassword(user)}
                          disabled={isResettingPassword}
                          title="Tetapkan semula kata laluan"
                          aria-label={`Tetapkan semula kata laluan ${user.name}`}
                        >
                          <KeyRound aria-hidden="true" />
                        </Button>
                        {/* Toggle Active/Inactive Icon */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`${iconBtn} ${user.is_active ? 'hover:bg-bad-soft hover:text-bad-ink' : 'hover:bg-ok-soft hover:text-ok-ink'}`}
                          onClick={() => toggleUserStatus(user.id, user.is_active)}
                          disabled={isTogglingStatus === user.id}
                          title={user.is_active ? 'Nyahaktifkan' : 'Aktifkan'}
                          aria-label={`${user.is_active ? 'Nyahaktifkan' : 'Aktifkan'} ${user.name}`}
                        >
                          {isTogglingStatus === user.id ? <Spinner /> : user.is_active ? <Ban aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filteredUsers.length > itemsPerPage && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
            <span className="text-xs text-ink-muted tabular">Halaman {currentPage} daripada {totalPages}</span>
            <Pager page={currentPage} total={totalPages} onChange={setCurrentPage} />
          </div>
        )}
      </Card>

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="edit-user-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !isUpdating && handleCancelEdit()} />
          <div className="relative w-full max-w-lg rounded-2xl border border-line bg-raised p-6 shadow-2xl">
            <h3 id="edit-user-title" className="text-lg font-semibold text-ink">Edit pengguna</h3>
            <p className="mt-0.5 text-[0.8125rem] text-ink-muted">{editingUser.name}</p>

            <div className="mt-5 space-y-4">
              {/* Role Selection */}
              <Field label="Peranan" htmlFor="edit-role">
                <Select
                  id="edit-role"
                  value={formData.role}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    role: e.target.value,
                    // Reset other fields when role changes
                    sector: '',
                    department_id: '',
                    jpn_id: ''
                  }))}
                >
                  <option value="">Pilih Peranan</option>
                  {roleOptions.map(role => (
                    <option key={role.value} value={role.value}>{role.label}</option>
                  ))}
                </Select>
              </Field>

              {/* Sector Selection for Peneraju */}
              {formData.role === 'peneraju_pemeriksaan' && (
                <Field label="Sektor" htmlFor="edit-sector">
                  <Select id="edit-sector" value={formData.sector} onChange={(e) => setFormData(prev => ({ ...prev, sector: e.target.value }))}>
                    <option value="">Pilih Sektor</option>
                    {sectorOptions.map(sector => (
                      <option key={sector.value} value={sector.value}>{sector.label}</option>
                    ))}
                  </Select>
                </Field>
              )}

              {/* Department Selection for Penyelaras Bahagian */}
              {formData.role === 'penyelaras_bahagian' && (
                <Field label="Bahagian" htmlFor="edit-dept">
                  <Select id="edit-dept" value={formData.department_id} onChange={(e) => setFormData(prev => ({ ...prev, department_id: e.target.value }))}>
                    <option value="">Pilih Bahagian</option>
                    {departments.map(dept => (
                      <option key={dept.id} value={dept.id}>{dept.name} ({dept.code})</option>
                    ))}
                  </Select>
                </Field>
              )}

              {/* JPN Selection for Penyelaras JPN and Penyelaras JNN */}
              {(formData.role === 'penyelaras_jpn' || formData.role === 'penyelaras_jnn') && (
                <Field
                  label="JPN"
                  htmlFor="edit-jpn"
                  hint={formData.role === 'penyelaras_jnn' ? 'Penyelaras JNN mempunyai akses lihat sahaja (read-only).' : undefined}
                >
                  <Select id="edit-jpn" value={formData.jpn_id} onChange={(e) => setFormData(prev => ({ ...prev, jpn_id: e.target.value }))}>
                    <option value="">Pilih JPN</option>
                    {jpnList.map(jpn => (
                      <option key={jpn.id} value={jpn.id}>{jpn.name} ({jpn.state})</option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={handleCancelEdit} disabled={isUpdating}>Batal</Button>
              <Button
                onClick={handleUpdateUser}
                disabled={isUpdating || !formData.role ||
                  (formData.role === 'peneraju_pemeriksaan' && !formData.sector) ||
                  (formData.role === 'penyelaras_bahagian' && !formData.department_id) ||
                  ((formData.role === 'penyelaras_jpn' || formData.role === 'penyelaras_jnn') && !formData.jpn_id)
                }
              >
                {isUpdating ? <><Spinner /> Mengemas kini…</> : 'Kemas kini'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {showPasswordModal && resetPasswordUser && temporaryPassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="pw-title">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-hidden="true" />
          <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-line bg-warn-soft px-6 py-5">
              <div className="flex size-10 items-center justify-center rounded-xl bg-warn/20 text-warn-ink">
                <KeyRound className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h3 id="pw-title" className="text-lg font-semibold text-ink">Kata laluan baharu</h3>
                <p className="text-[0.8125rem] text-warn-ink">Kata laluan telah berjaya ditetapkan semula</p>
              </div>
            </div>

            <div className="space-y-4 p-6">
              {/* User Info */}
              <div className="rounded-lg border border-line bg-sunken p-3.5">
                <p className="font-medium text-ink">{resetPasswordUser.name}</p>
                <p className="text-[0.8125rem] text-ink-muted">{resetPasswordUser.email}</p>
              </div>

              {/* Temporary Password Display */}
              <Field label="Kata laluan sementara" htmlFor="temp-pw" hint="Klik butang untuk salin kata laluan.">
                <Input
                  id="temp-pw"
                  value={temporaryPassword}
                  readOnly
                  className="h-12 border-warn/50 font-mono [&_input]:font-mono [&_input]:text-lg [&_input]:tracking-wider [&_input]:text-warn-ink"
                  trailing={
                    <Button size="sm" variant="secondary" onClick={copyPasswordToClipboard} title="Salin ke papan klip">
                      <Copy aria-hidden="true" /> Salin
                    </Button>
                  }
                />
              </Field>

              {/* Important Notice */}
              <Alert tone="bad" title="Penting">
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  <li>Kata laluan ini hanya dipaparkan SEKALI sahaja</li>
                  <li>Emel telah dihantar kepada pengguna dengan kata laluan yang sama</li>
                  <li>Pengguna MESTI menukar kata laluan selepas log masuk pertama</li>
                  <li>Simpan kata laluan ini dengan selamat jika pengguna memerlukannya</li>
                </ul>
              </Alert>

              {/* Email Confirmation */}
              <Alert tone="ok">
                Emel pengesahan telah dihantar ke <span className="font-semibold">{resetPasswordUser.email}</span>
              </Alert>

              <div className="flex justify-end">
                <Button onClick={handleClosePasswordModal}>Tutup</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}