'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import DocumentUpload from '@/components/DocumentUpload'
import DocumentList from '@/components/DocumentList'
import RichTextRenderer from '@/components/RichTextRenderer'
import { getStatusColor, formatDate, getStatusText, capitalizeWords } from '@/lib/utils'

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

interface Pemeriksaan {
  NamaPemeriksaan: string
  Tahun: string
}

interface Document {
  id: string
  fileName: string
  fileSize: number
  googleDriveLink: string
  uploadedAt: string
  uploader?: {
    name: string
  }
  department?: { id: string; name: string; code: string } | null
  jpn?: { id: string; name: string; state: string } | null
}

type StatusType = 'belum_selesai' | 'dalam_tindakan' | 'selesai'

interface SyorDetail {
  id: string
  title: string
  description: string
  priority: string
  pemeriksaan_type?: string
  due_date?: string
  response_deadline?: string
  created_by?: string
  assigned_to_department?: string | null
  assigned_to_jpn?: string | null
  created_at?: string
  creator?: { name?: string }
  department?: { name?: string; code?: string } | null
  jpn?: { name?: string; state?: string } | null
  departments?: Array<{ id?: string; name?: string; code?: string }>
  jpns?: Array<{ id?: string; name?: string; state?: string }>
  status_tracking?: Array<{
    id?: string
    status?: StatusType | string
    weight?: number
    comments?: string
    updated_at?: string
    assigned_department?: { id?: string; name?: string; code?: string } | null
    assigned_jpn?: { id?: string; name?: string; state?: string } | null
    updater?: {
      name?: string
      department?: { name?: string; code?: string } | null
      jpn?: { name?: string; state?: string } | null
      sector?: string | null
    }
  }>
}

export default function SyorDetailsPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const params = useParams()
  const syorId = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] : ''

  const [syor, setSyor] = useState<SyorDetail | null>(null)
  const [documents, setDocuments] = useState<Document[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [jpns, setJpns] = useState<JPN[]>([])
  const [jnnZoneJpnIds, setJnnZoneJpnIds] = useState<string[]>([])
  const jnnZoneJpnIdsRef = useRef<string[]>([]) // Ref — avoids render race condition
  const [pemeriksaanList, setPemeriksaanList] = useState<Pemeriksaan[]>([])
  const [filteredPemeriksaan, setFilteredPemeriksaan] = useState<Pemeriksaan[]>([])
  const [pemeriksaanSearch, setPemeriksaanSearch] = useState('')
  const [showPemeriksaanDropdown, setShowPemeriksaanDropdown] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // Form data for editing
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: '',
    pemeriksaan_type: '',
    due_date: '',
    response_deadline: '',
    assigned_to_department: '',
    assigned_to_jpn: '',
    tindakan_comments: '',
    tindakan_status: 'belum_selesai'
  })

  // Per-entity responses for admin/peneraju in edit mode
  // key = `jpn-{id}` or `dept-{id}`, value = { status, comments }
  const [entityResponses, setEntityResponses] = useState<Record<string, { status: string; comments: string }>>({})

  const updateEntityResponse = (key: string, field: 'status' | 'comments', value: string) => {
    setEntityResponses(prev => ({
      ...prev,
      [key]: { ...prev[key], status: prev[key]?.status || 'belum_selesai', comments: prev[key]?.comments || '', [field]: value }
    }))
  }

  // Fetch syor details
  useEffect(() => {
    async function fetchSyorDetails() {
      try {
        setLoading(true)
        setError(null)

        const { data, error: fetchError } = await supabase
          .from('syor')
          .select(`
            *,
            creator:created_by(name),
            department:assigned_to_department(name, code),
            jpn:assigned_to_jpn(name, state),
            status_tracking(
              id,
              status,
              weight,
              comments,
              updated_at,
              assigned_department:department_id(id, name, code),
              assigned_jpn:jpn_id(id, name, state),
              updater:updated_by(
                name,
                department:department_id(name, code),
                jpn:jpn_id(name, state),
                sector
              )
            )
          `)
          .eq('id', syorId)
          .maybeSingle()

        if (fetchError) {
          console.error('Syor fetch error:', fetchError, 'Data:', data, 'SyorId:', syorId)
          throw new Error(fetchError?.message || 'Syor tidak dijumpai atau data tidak lengkap')
        }
        if (!data) {
          setSyor(null);
          setError('Syor tidak dijumpai. Data mungkin telah dipadam atau tidak lengkap.');
          return;
        }

        // Sort status_tracking to get the latest first
        const sortedStatusTracking = Array.isArray(data.status_tracking)
          ? data.status_tracking.sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime())
          : [];

        const latestStatusData = sortedStatusTracking?.[0] || {};

        // Extract assigned departments and JPNs from status_tracking (NEW - support multiple assignments)
        const assignedDepartments = sortedStatusTracking
          .filter((st: any) => st.assigned_department)
          .map((st: any) => st.assigned_department)
          .filter((dept: any, index: number, self: any[]) => 
            index === self.findIndex((d: any) => d?.id === dept?.id)
          ); // Remove duplicates

        const assignedJPNs = sortedStatusTracking
          .filter((st: any) => st.assigned_jpn)
          .map((st: any) => st.assigned_jpn)
          .filter((jpn: any, index: number, self: any[]) => 
            index === self.findIndex((j: any) => j?.id === jpn?.id)
          ); // Remove duplicates

        setSyor({
          ...data,
          title: data.title || '-',
          description: data.description || '-',
          priority: data.priority || '-',
          pemeriksaan_type: data.pemeriksaan_type || '-',
          due_date: data.due_date || '-',
          response_deadline: data.response_deadline || '-',
          assigned_to_department: data.assigned_to_department || '-',
          assigned_to_jpn: data.assigned_to_jpn || '-',
          creator: data.creator || { name: '-' },
          // Use first assigned department/JPN for backward compatibility with single-value display
          department: assignedDepartments[0] || { name: '-', code: '-' },
          jpn: assignedJPNs[0] || { name: '-', state: '-' },
          // Store multiple assignments for new multi-display
          departments: assignedDepartments,
          jpns: assignedJPNs,
          status_tracking: sortedStatusTracking
        });
        setFormData({
          title: data.title || '',
          description: data.description || '',
          priority: data.priority || '',
          pemeriksaan_type: data.pemeriksaan_type || '',
          due_date: data.due_date || '',
          response_deadline: data.response_deadline || '',
          assigned_to_department: assignedDepartments[0]?.id || '',
          assigned_to_jpn: assignedJPNs[0]?.id || '',
          tindakan_comments: '',
          tindakan_status: 'belum_selesai'
        });
        setPemeriksaanSearch(data.title || '-')

      } catch (err) {
        console.error('Error fetching syor details:', err)
        setError(err instanceof Error ? err.message : 'Ralat memuat syor: ' + String(err))
      } finally {
        setLoading(false)
      }
    }

    if (syorId) {
      fetchSyorDetails()
      fetchDocuments()
    }
  }, [syorId])

  // For penyelaras_jnn: compute all JPN IDs in the same JNN zone
  useEffect(() => {
    async function fetchJnnZoneJpnIds() {
      if (user?.role !== 'penyelaras_jnn' || !user?.jpn_id) return
      const { data: userJpn } = await supabase.from('jpn').select('jnn_zone').eq('id', user.jpn_id).single()
      if (userJpn?.jnn_zone) {
        const { data: zoneJpns } = await supabase.from('jpn').select('id').eq('jnn_zone', userJpn.jnn_zone)
        const ids = zoneJpns?.map((j: any) => j.id) || [user.jpn_id]
        jnnZoneJpnIdsRef.current = ids
        setJnnZoneJpnIds(ids)
      } else {
        jnnZoneJpnIdsRef.current = [user.jpn_id]
        setJnnZoneJpnIds([user.jpn_id])
      }
    }
    fetchJnnZoneJpnIds()
  }, [user?.jpn_id, user?.role])

  // Fetch documents for this syor
  const fetchDocuments = async () => {
    try {
      const response = await fetch(`/api/syor/${syorId}/documents`);
      const result = await response.json();

      // Always set documents even if response not ok (API returns empty array on error)
      setDocuments(result.documents || [])

    } catch (error) {
      console.error('Error fetching documents:', error)
      setDocuments([]) // Set empty array on fetch failure
    }
  }

  // Fetch departments and JPNs for editing
  useEffect(() => {
    async function fetchOptions() {
      try {
        // Fetch departments
        const { data: deptData, error: deptError } = await supabase
          .from('departments')
          .select('id, name, code')
          .order('name')

        if (deptError) throw deptError
        setDepartments(deptData || [])

        // Fetch JPNs
        const { data: jpnData, error: jpnError } = await supabase
          .from('jpn')
          .select('id, name, state')
          .order('name')

        if (jpnError) throw jpnError
        setJpns(jpnData || [])

        // Fetch pemeriksaan data from MOE API (via server-side proxy to avoid CORS)
        try {
          const currentYear = new Date().getFullYear().toString()
          const response = await fetch('/api/moe-pemeriksaan?endpoint=tknamapemeriksaan')
          
          if (!response.ok) {
            throw new Error('Failed to fetch pemeriksaan data')
          }

          const data = await response.json()
          
          // Filter by current year
          const currentYearData = data.filter((item: Pemeriksaan) => item.Tahun === currentYear)
          
          setPemeriksaanList(currentYearData)
          setFilteredPemeriksaan(currentYearData)
        } catch (apiError) {
          console.error('Error fetching pemeriksaan:', apiError)
        }

      } catch (error) {
        console.error('Error fetching options:', error)
      }
    }

    fetchOptions()
  }, [])

  // Filter pemeriksaan based on search
  useEffect(() => {
    if (!pemeriksaanSearch.trim()) {
      setFilteredPemeriksaan(pemeriksaanList)
    } else {
      const filtered = pemeriksaanList.filter(item =>
        item.NamaPemeriksaan.toLowerCase().includes(pemeriksaanSearch.toLowerCase())
      )
      setFilteredPemeriksaan(filtered)
    }
  }, [pemeriksaanSearch, pemeriksaanList])

  const handlePemeriksaanSelect = (namaPemeriksaan: string) => {
    setFormData({ ...formData, title: namaPemeriksaan })
    setPemeriksaanSearch(namaPemeriksaan)
    setShowPemeriksaanDropdown(false)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))

    // Clear the other assignment field when one is selected
    if (name === 'assigned_to_department' && value) {
      setFormData(prev => ({ ...prev, assigned_to_jpn: '' }))
    } else if (name === 'assigned_to_jpn' && value) {
      setFormData(prev => ({ ...prev, assigned_to_department: '' }))
    }
  }

  const handleRichTextChange = (e: React.FormEvent<HTMLDivElement>) => {
    const content = e.currentTarget.innerHTML
    setFormData(prev => ({ ...prev, description: content }))
  }

  const handleSave = async () => {
    if (!user || !syor) return

    setSaving(true)
    setError(null)
    setSuccess('')

    try {
      console.log('🔄 Starting save process...', { user: user.email, role: user.role });

      // Validate required fields
      if (!formData.title?.trim()) {
        throw new Error('Tajuk syor tidak boleh kosong');
      }
      if (!formData.description?.trim()) {
        throw new Error('Huraian syor tidak boleh kosong');
      }
      if (!formData.priority) {
        throw new Error('Prioriti mesti dipilih');
      }
      if (!formData.pemeriksaan_type) {
        throw new Error('Nama pemeriksaan mesti dipilih');
      }
      // Date fields are only required for admin/peneraju who can edit the syor
      const isAdminOrPeneraju = user.role === 'admin' || user.role === 'peneraju_pemeriksaan'
      if (isAdminOrPeneraju) {
        if (!formData.due_date) {
          throw new Error('Tarikh akhir tindakan mesti diisi');
        }
        if (!formData.response_deadline) {
          throw new Error('Tarikh maklum balas mesti diisi');
        }
      }
      // Check if syor has assignments (via status_tracking)
      if (!syor.departments?.length && !syor.jpns?.length) {
        throw new Error('Syor mesti diassign kepada Bahagian atau JPN');
      }

      // Check permissions - use the canEdit constant defined earlier
      // (already fixed to check departments/jpns arrays)
      if (!canEdit && !canEditTindakan) {
        throw new Error('Anda tidak mempunyai kebenaran untuk mengedit syor ini')
      }

      console.log('✅ Permission check passed');

      // ===== DATE VALIDATION =====
      // Use syor state dates (from latest DB fetch) for reliable comparison.
      // formData dates could diverge if admin/peneraju edited but hasn't saved yet.
      const dbDueDateRaw = syor.due_date || formData.due_date
      const dbResponseDeadlineRaw = syor.response_deadline || formData.response_deadline

      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const dueDate = new Date(dbDueDateRaw || '')
      const responseDeadline = new Date(dbResponseDeadlineRaw || '')
      dueDate.setHours(0, 0, 0, 0)
      responseDeadline.setHours(0, 0, 0, 0)

      // Validate response_deadline <= due_date (admin/peneraju only — they set the dates)
      if (isAdminOrPeneraju && dbResponseDeadlineRaw && dbDueDateRaw) {
        if (responseDeadline > dueDate) {
          setError('Tarikh maklum balas mesti sebelum atau sama dengan tarikh akhir tindakan.');
          setSaving(false);
          return;
        }
      }

      // Penyelaras (JPN/Bahagian) — block from submitting if deadline has passed
      if (!isAdminOrPeneraju && (user.role === 'penyelaras_bahagian' || user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn')) {
        const duePast = dueDate < today
        const respPast = responseDeadline < today

        if (duePast || respPast) {
          const pastLabels: string[] = []
          if (duePast) pastLabels.push(`Tarikh Akhir Tindakan (${formatDate(dbDueDateRaw || '')})`)
          if (respPast) pastLabels.push(`Tarikh Maklum Balas (${formatDate(dbResponseDeadlineRaw || '')})`)

          setError(
            `${pastLabels.join(' dan ')} sudah lepas. Sila hubungi peneraju/admin untuk melanjutkan tarikh.`
          );
          setSaving(false);
          return;
        }

        // Validate required date fields exist for penyelaras
        if (!dbDueDateRaw || !dbResponseDeadlineRaw) {
          setError('Tarikh akhir tindakan atau tarikh maklum balas belum ditetapkan oleh peneraju. Sila hubungi admin.');
          setSaving(false);
          return;
        }
      }

      // Admin/peneraju can always edit (even past dates), but warn them
      if (isAdminOrPeneraju && dbDueDateRaw && dbResponseDeadlineRaw) {
        if (dueDate < today || responseDeadline < today) {
          console.warn('⚠️ Admin/peneraju editing past dates:', {
            due_date: dbDueDateRaw,
            response_deadline: dbResponseDeadlineRaw
          });
        }
      }

      // Update syor basic info (only admin/peneraju can edit)
      if (isAdminOrPeneraju) {
        console.log('📝 Updating syor data...', {
          title: formData.title.substring(0, 50),
          pemeriksaan_type: formData.pemeriksaan_type,
          due_date: formData.due_date,
          response_deadline: formData.response_deadline
        });

        const syorData = {
          title: formData.title.trim(),
          description: formData.description.trim(),
          priority: formData.priority as 'rendah' | 'sederhana' | 'tinggi' | 'kritikal',
          pemeriksaan_type: formData.pemeriksaan_type,
          due_date: formData.due_date,
          response_deadline: formData.response_deadline,
          // Keep deprecated columns as NULL (assignments now in status_tracking)
          assigned_to_department: null,
          assigned_to_jpn: null,
          updated_at: new Date().toISOString()
        }

        // Use API route with service role to bypass potential RLS on syor table
        const syorPatchRes = await fetch(`/api/syor/${syorId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ syor: syorData }),
        })
        const syorPatchBody = await syorPatchRes.json()

        if (!syorPatchRes.ok) {
          console.error('❌ Syor update error:', syorPatchBody);
          throw new Error(`Ralat update syor: ${syorPatchBody.error || syorPatchRes.statusText}`);
        }

        console.log('✅ Syor updated successfully:', syorPatchBody.data);
      }

      // Update status tracking - all roles with canEditTindakan can insert
      if (canEditTindakan) {

        if (isAdminOrPeneraju) {
          // Admin/peneraju: submit per-entity records for each filled response
          const records: any[] = []
          for (const [key, resp] of Object.entries(entityResponses)) {
            if (!resp.comments.trim() && !resp.status) continue // skip empty entries
            const statusEnum = ['belum_selesai', 'dalam_tindakan', 'selesai']
            const safeStatus = statusEnum.includes(resp.status) ? resp.status : 'belum_selesai'
            // Resolve entity IDs from the key
            const isJpnKey = key.startsWith('jpn-')
            const entityId = key.replace(/^(jpn|dept)-/, '')
            const matchingSt = syor.status_tracking?.find(st =>
              isJpnKey ? st.assigned_jpn?.id === entityId : st.assigned_department?.id === entityId
            )
            if (!matchingSt) continue
            records.push({
              syor_id: syorId,
              department_id: isJpnKey ? null : (matchingSt.assigned_department?.id || null),
              jpn_id: isJpnKey ? (matchingSt.assigned_jpn?.id || null) : null,
              status: safeStatus as StatusType,
              weight: safeStatus === 'belum_selesai' ? 0 : safeStatus === 'dalam_tindakan' ? 0.5 : 1,
              comments: resp.comments.trim() || '-',
              updated_by: user.id,
              updated_at: new Date().toISOString()
            })
          }
          if (records.length > 0) {
            const statusResponse = await fetch('/api/status-tracking', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ records }),
            })
            if (!statusResponse.ok) {
              const errBody = await statusResponse.json().catch(() => ({}))
              throw new Error(errBody.error || 'Gagal simpan status tindakan')
            }
          }
        } else if (formData.tindakan_comments.trim()) {
          // Penyelaras: single response for their own entity
          const statusEnum = ['belum_selesai', 'dalam_tindakan', 'selesai']
          const safeStatus = statusEnum.includes(formData.tindakan_status) ? formData.tindakan_status : 'belum_selesai'
          const departmentId = user.role === 'penyelaras_bahagian' ? (user.department_id || null) : null
          const jpnId = (user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn') ? (user.jpn_id || null) : null
          const statusResponse = await fetch('/api/status-tracking', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              records: [{
                syor_id: syorId,
                department_id: departmentId,
                jpn_id: jpnId,
                status: safeStatus as StatusType,
                weight: safeStatus === 'belum_selesai' ? 0 : safeStatus === 'dalam_tindakan' ? 0.5 : 1,
                comments: formData.tindakan_comments.trim(),
                updated_by: user.id,
                updated_at: new Date().toISOString()
              }]
            }),
          })
          if (!statusResponse.ok) {
            const errBody = await statusResponse.json().catch(() => ({}))
            throw new Error(errBody.error || 'Gagal simpan status tindakan')
          }
        }
      }

      setSuccess('Syor berjaya dikemas kini!')
      setError(null)
      setIsEditing(false)
      setEntityResponses({})

      // Send email notification to penyelaras when peneraju/admin submits tindakan
      const hasEntityResponses = Object.values(entityResponses).some(r => r.comments.trim())
      if (
        (user.role === 'admin' || user.role === 'peneraju_pemeriksaan') &&
        canEditTindakan &&
        hasEntityResponses
      ) {
        const summaryComments = Object.entries(entityResponses)
          .filter(([, r]) => r.comments.trim())
          .map(([key, r]) => {
            const st = syor.status_tracking?.find(s =>
              key.startsWith('jpn-') ? s.assigned_jpn?.id === key.replace('jpn-', '') : s.assigned_department?.id === key.replace('dept-', '')
            )
            const entityName = st?.assigned_jpn?.name || st?.assigned_department?.name || key
            return `[${entityName}] ${r.comments.trim()}`
          })
          .join('\n')
        fetch('/api/syor/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'tindakan',
            syorId,
            creatorName: user.name,
            tindakanComments: summaryComments,
            tindakanStatus: 'dalam_tindakan',
          }),
        }).catch((err) => console.warn('⚠️ Email notify failed (non-blocking):', err))
      }

      // Bell notification: when penyelaras submits maklum balas, notify the creator (admin/peneraju)
      if (
        (user.role === 'penyelaras_bahagian' || user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn') &&
        canEditTindakan &&
        formData.tindakan_comments.trim() &&
        syor.created_by
      ) {
        // Use API route to bypass notifications RLS (custom auth = auth.uid() is null)
        fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            notification: {
              user_id: syor.created_by,
              syor_id: syorId,
              type: 'status_update',
              title: `Respons Baharu: ${syor.title}`,
              message: `${user.name || 'Penyelaras'} telah memberi maklum balas: "${formData.tindakan_comments.trim().slice(0, 100)}"`,
              read: false,
            }
          }),
        }).then(res => {
          if (!res.ok) res.json().then(b => console.warn('⚠️ Bell notify to creator failed (non-blocking):', b.error))
          else console.log('🔔 Bell notification sent to creator')
        }).catch(err => console.warn('⚠️ Bell notify to creator failed (non-blocking):', err))
      }
      
      console.log('✅ Save completed successfully');

      // Refresh data
      setTimeout(() => {
        window.location.reload();
      }, 1000)

    } catch (err) {
      console.error('💥 Save error (raw):', err);
      console.error('💥 Error type:', typeof err);
      console.error('💥 Error constructor:', err?.constructor?.name);
      console.error('💥 Error keys:', err ? Object.keys(err) : 'null');
      console.error('💥 Error stringified:', JSON.stringify(err, null, 2));
      
      let errorMessage = 'Ralat tidak diketahui';
      
      if (err instanceof Error) {
        errorMessage = err.message;
      } else if (err && typeof err === 'object') {
        // Handle Supabase errors or other object errors
        const errObj = err as any;
        if (errObj.message) {
          errorMessage = errObj.message;
        } else if (errObj.error) {
          errorMessage = typeof errObj.error === 'string' ? errObj.error : JSON.stringify(errObj.error);
        } else if (errObj.details) {
          errorMessage = errObj.details;
        } else {
          errorMessage = JSON.stringify(err);
        }
      } else if (typeof err === 'string') {
        errorMessage = err;
      } else {
        errorMessage = String(err);
      }
      
      setError('Ralat menyimpan: ' + errorMessage);
      setSuccess('');
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteHistory = async (statusId: string) => {
    if (!user || !canDeleteHistory) return
    
    if (!confirm('Adakah anda pasti untuk memadam rekod sejarah tindakan ini?')) {
      return
    }

    setDeleting(statusId)
    console.log('🗑️ Attempting to delete status_tracking record:', statusId)
    console.log('🔐 User role:', user.role)
    console.log('🔐 User ID:', user.id)
    
    try {
      // Call API route to delete (service role bypasses RLS)
      const response = await fetch(`/api/status-tracking/${statusId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
      })

      const result = await response.json()
      console.log('🗑️ Delete API response:', { 
        status: response.status, 
        ok: response.ok,
        result 
      })

      if (!response.ok) {
        console.error('❌ Delete failed:', result)
        throw new Error(result.error || 'Gagal memadam rekod sejarah tindakan')
      }

      console.log('✅ Status tracking deleted successfully')
      setSuccess('Rekod sejarah tindakan berjaya dipadam!')
      
      // Refresh data after short delay
      setTimeout(() => {
        window.location.reload()
      }, 1000)

    } catch (err) {
      console.error('❌ Delete error:', err)
      const errorMessage = err instanceof Error ? err.message : 'Ralat tidak diketahui'
      setError(`Ralat memadam rekod: ${errorMessage}`)
    } finally {
      setDeleting(null)
    }
  }

  // Document upload handlers
  const handleDocumentUpload = (document: Document) => {
    setDocuments(prev => [document, ...prev])
    setSuccess('Dokumen berjaya dimuat naik!')
  }

  const handleDocumentDeleted = (documentId: string) => {
    setDocuments(prev => prev.filter(doc => doc.id !== documentId))
    setSuccess('Dokumen berjaya dipadam!')
  }

  // Delete syor handler (admin-only)
  const handleDeleteSyor = async () => {
    if (!user || !syor || user.role !== 'admin') {
      setError('Hanya admin boleh memadam Perakuan Menteri')
      return
    }

    setIsDeleting(true)
    setError(null)

    try {
      console.log('🗑️ Deleting syor:', syorId)

      const response = await fetch(`/api/syor/${syorId}?userEmail=${encodeURIComponent(user.email)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
      })

      const result = await response.json()

      if (!response.ok) {
        console.error('❌ Delete failed:', result)
        throw new Error(result.error || 'Gagal memadam Perakuan Menteri')
      }

      console.log('✅ Syor deleted successfully:', result)
      
      // Redirect to syor list page after successful deletion
      setSuccess('Perakuan Menteri berjaya dipadam! Mengalihkan ke senarai Perakuan Menteri...')
      setTimeout(() => {
        router.push('/syor')
      }, 1500)

    } catch (err) {
      console.error('❌ Delete syor error:', err)
      const errorMessage = err instanceof Error ? err.message : 'Ralat tidak diketahui'
      setError(`Ralat memadam Perakuan Menteri: ${errorMessage}`)
      setShowDeleteConfirm(false)
      setIsDeleting(false)
    }
  }

  const canEdit = Boolean(
    user && syor && (
      user.role === 'admin' ||
      user.role === 'peneraju_pemeriksaan' ||
      (user.role === 'penyelaras_bahagian' && syor.departments?.some(dept => dept?.id === user.department_id)) ||
      (user.role === 'penyelaras_jpn' && syor.jpns?.some(jpn => jpn?.id === user.jpn_id))
    )
  )

  const canEditBasicInfo = Boolean(user && (user.role === 'admin' || user.role === 'peneraju_pemeriksaan'))

  const canEditTindakan = Boolean(
    user && syor && (
      user.role === 'admin' ||
      user.role === 'peneraju_pemeriksaan' ||
      (user.role === 'penyelaras_bahagian' && syor.departments?.some(dept => dept?.id === user.department_id)) ||
      (user.role === 'penyelaras_jpn' && syor.jpns?.some(jpn => jpn?.id === user.jpn_id))
    )
  )

  const canUploadDocuments = Boolean(
    user && syor && (
      user.role === 'admin' ||
      user.role === 'peneraju_pemeriksaan' ||
      (user.role === 'penyelaras_bahagian' && syor.departments?.some(dept => dept?.id === user.department_id)) ||
      (user.role === 'penyelaras_jpn' && syor.jpns?.some(jpn => jpn?.id === user.jpn_id))
    )
  )

  const canDeleteHistory = Boolean(user && (user.role === 'admin' || user.role === 'peneraju_pemeriksaan'))

  // Read-only indicator for penyelaras_jnn
  // Removed unused variable isReadOnly

  // Check authentication - redirect if no user
  useEffect(() => {
    if (!authLoading && !user) {
      console.log('Redirecting to login - no user found')
      router.push('/login')
    }
  }, [user, authLoading, router])

  // Show loading if either auth is loading or data is loading
  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
          <p className="text-slate-300 text-lg">
            {authLoading ? 'Mengesahkan pengguna...' : 'Memuat butiran Perakuan Menteri...'}
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="max-w-md mx-auto cloudpeak-card p-8">
          <div className="text-center">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-white mb-3">Ralat Memuat Syor</h3>
            <p className="text-slate-300 mb-6">{error}</p>
            <button
              onClick={() => router.back()}
              className="cloudpeak-button px-6 py-3 rounded-lg transition-all"
            >
              Kembali
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!syor) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="text-center">
          <h3 className="text-xl font-bold text-white mb-4">Syor Tidak Dijumpai</h3>
          <button
            onClick={() => router.back()}
            className="cloudpeak-button px-6 py-3 rounded-lg transition-all"
          >
            Kembali
          </button>
        </div>
      </div>
    )
  }

  // Get the latest status by sorting by updated_at descending
  const latestStatus = Array.isArray(syor.status_tracking)
    ? [...syor.status_tracking].sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime())[0]
    : undefined

  // Build per-entity (JPN/Bahagian) latest status map
  const latestPerEntityMap = new Map<string, NonNullable<typeof latestStatus>>()
  if (Array.isArray(syor.status_tracking)) {
    const sorted = [...syor.status_tracking].sort(
      (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
    )
    for (const st of sorted) {
      const key = st.assigned_jpn?.id
        ? `jpn-${st.assigned_jpn.id}`
        : st.assigned_department?.id
        ? `dept-${st.assigned_department.id}`
        : null
      if (key && !latestPerEntityMap.has(key)) latestPerEntityMap.set(key, st)
    }
  }
  const entityLatestList = Array.from(latestPerEntityMap.values())

  // Overall status: "Selesai" only if ALL entities replied "selesai", else aggregate
  const overallStatus: StatusType =
    entityLatestList.length === 0
      ? 'belum_selesai'
      : entityLatestList.every(s => s.status === 'selesai')
      ? 'selesai'
      : entityLatestList.some(s => s.status === 'dalam_tindakan' || s.status === 'selesai')
      ? 'dalam_tindakan'
      : 'belum_selesai'

  const selesaiCount = entityLatestList.filter(s => s.status === 'selesai').length
  const totalEntities = entityLatestList.length

  // User's own entity latest (for penyelaras view)
  const userLatestStatus = user
    ? entityLatestList.find(st =>
        (user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn')
          ? st.assigned_jpn?.id === user.jpn_id
          : user.role === 'penyelaras_bahagian'
          ? st.assigned_department?.id === user.department_id
          : false
      ) ?? null
    : null

  // Show reminder if penyelaras uploaded a document but hasn't submitted a proper response
  const DEFAULT_AUTO_COMMENT = 'Syor baharu telah dicipta dan menunggu tindakan.'
  const hasProperResponse = userLatestStatus &&
    userLatestStatus.status !== 'belum_selesai' &&
    userLatestStatus.comments &&
    userLatestStatus.comments !== DEFAULT_AUTO_COMMENT
  const isPenyelaras = user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn'
  const showUploadReminderBanner = isPenyelaras && documents.length > 0 && !hasProperResponse

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
      <DashboardHeader />
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-5xl mx-auto">
          {/* Header */}
          <div className="mb-8 flex items-center justify-between">
            <div>
              <button
                onClick={() => router.back()}
                className="mb-6 text-blue-400 hover:text-blue-300 flex items-center gap-2 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Kembali ke Senarai Perakuan Menteri
              </button>
              <h1 className="text-4xl font-bold cloudpeak-title mb-3">Butiran Perakuan Menteri</h1>
              <p className="text-slate-300 text-lg">
                Dicipta pada {formatDate(syor.created_at)} oleh {syor.creator?.name}
              </p>
            </div>
            
            {canEdit && (
              <div className="flex gap-3">
                {!isEditing ? (
                  <>
                    <button
                      onClick={() => setIsEditing(true)}
                      className="cloudpeak-button px-6 py-3 rounded-lg font-medium transition-all transform hover:scale-105"
                    >
                      Edit Perakuan Menteri
                    </button>
                    {/* Admin-only delete button */}
                    {user?.role === 'admin' && (
                      <button
                        onClick={() => setShowDeleteConfirm(true)}
                        className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-all transform hover:scale-105"
                        title="Hanya admin boleh memadam Perakuan Menteri"
                      >
                        🗑️ Padam Perakuan Menteri
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => { setIsEditing(false); setEntityResponses({}) }}
                      className="px-6 py-3 border border-slate-500 text-slate-300 rounded-lg hover:bg-slate-600/30 transition-all font-medium"
                    >
                      Batal
                    </button>
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="cloudpeak-button px-6 py-3 rounded-lg font-medium bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 disabled:opacity-50 transition-all transform hover:scale-105"
                    >
                      {saving ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Error/Success Messages */}
          {error && (
            <div className="mb-6 p-4 bg-red-500/20 border border-red-500/30 rounded-lg">
              <p className="text-red-300 text-sm">{error}</p>
            </div>
          )}
          
          {success && (
            <div className="mb-6 p-4 bg-green-500/20 border border-green-500/30 rounded-lg">
              <p className="text-green-300 text-sm">{success}</p>
            </div>
          )}

          {/* Main Content */}
          <div className="cloudpeak-card rounded-xl overflow-hidden">
            {/* Status Header */}
            <div className="px-8 py-6 bg-slate-700/30 border-b border-slate-600">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <span 
                    className={`cloudpeak-badge px-4 py-2 text-sm font-medium rounded-full ${getStatusColor(overallStatus)}`}
                  >
                    {getStatusText(overallStatus)}
                  </span>
                  {totalEntities > 0 && (
                    <span className="text-sm text-slate-400">
                      Selesai: <span className="text-white font-medium">{selesaiCount}/{totalEntities}</span> JPN/Bahagian
                    </span>
                  )}
                </div>
                <div className="text-sm text-slate-400">
                  ID: <span className="text-white font-mono">{syor.id}</span>
                </div>
              </div>
            </div>

            <div className="p-8 space-y-8">
              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-white mb-3">
                  Nama Pemeriksaan
                </label>
                {isEditing && canEditBasicInfo ? (
                  <div className="relative">
                    <input
                      type="text"
                      value={pemeriksaanSearch}
                      onChange={(e) => {
                        setPemeriksaanSearch(e.target.value)
                        setShowPemeriksaanDropdown(true)
                      }}
                      onFocus={() => setShowPemeriksaanDropdown(true)}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white placeholder-slate-400"
                      placeholder="Cari nama pemeriksaan..."
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </div>
                    
                    {showPemeriksaanDropdown && filteredPemeriksaan.length > 0 && (
                      <div className="absolute z-50 w-full mt-2 bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-64 overflow-y-auto">
                        {filteredPemeriksaan.map((item, index) => (
                          <button
                            key={index}
                            type="button"
                            onClick={() => handlePemeriksaanSelect(item.NamaPemeriksaan)}
                            className="w-full text-left px-4 py-3 hover:bg-slate-700 transition-colors text-white border-b border-slate-700 last:border-b-0"
                          >
                            <div className="font-medium">{item.NamaPemeriksaan}</div>
                            <div className="text-xs text-slate-400 mt-1">Tahun: {item.Tahun}</div>
                          </button>
                        ))}
                      </div>
                    )}
                    
                    {showPemeriksaanDropdown && filteredPemeriksaan.length === 0 && pemeriksaanSearch && (
                      <div className="absolute z-50 w-full mt-2 bg-slate-800 border border-slate-600 rounded-lg shadow-xl p-4">
                        <p className="text-slate-400 text-sm">Tiada pemeriksaan dijumpai untuk &quot;{pemeriksaanSearch}&quot;</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <h2 className="text-2xl font-bold text-white">{!syor.title || syor.title === '-' ? 'Tidak Berkaitan' : syor.title}</h2>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-white mb-3">
                  Kandungan Syor (Perakuan Menteri)
                </label>
                {isEditing && canEditBasicInfo ? (
                  <textarea
                    name="description"
                    value={formData.description.replace(/<[^>]+>/g, '')}
                    onChange={handleInputChange}
                    rows={6}
                    className="w-full min-h-32 px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white focus:outline-none rich-text-content"
                    placeholder="Masukkan kandungan syor..."
                  />
                ) : (
                  <div 
                    className="rich-text-content bg-slate-700/30 p-6 rounded-lg leading-relaxed"
                    style={{ color: '#cbd5e1 !important' }}
                    dangerouslySetInnerHTML={{ __html: (!syor.description || syor.description === '-' || syor.description === '<p>-</p>' || syor.description === '<p></p>' || syor.description.trim() === '') ? '<p>Tidak Berkaitan</p>' : syor.description }}
                  />
                )}
              </div>

              {/* Assignment Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Bahagian
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <select
                      name="assigned_to_department"
                      value={formData.assigned_to_department}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    >
                      <option value="">Pilih Bahagian</option>
                      {departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name} ({dept.code})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-slate-300 text-lg">
                      {syor.departments && syor.departments.length > 0 ? (
                        <div className="space-y-2">
                          {syor.departments.map((dept: any, index: number) => (
                            <div key={dept.id || index} className="flex items-center gap-2">
                              <span className="text-blue-400">•</span>
                              <span>{dept.name} ({dept.code})</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p>Tidak Berkaitan</p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    JPN
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <select
                      name="assigned_to_jpn"
                      value={formData.assigned_to_jpn}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    >
                      <option value="">Pilih JPN</option>
                      {jpns.map((jpn) => (
                        <option key={jpn.id} value={jpn.id}>
                          {jpn.name} ({jpn.state})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-slate-300 text-lg">
                      {syor.jpns && syor.jpns.length > 0 ? (
                        <div className="space-y-2">
                          {syor.jpns.map((jpn: any, index: number) => (
                            <div key={jpn.id || index} className="flex items-center gap-2">
                              <span className="text-blue-400">•</span>
                              <span>{jpn.name} ({jpn.state})</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p>Tidak Berkaitan</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Priority and Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Keutamaan
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <select
                      name="priority"
                      value={formData.priority}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    >
                      <option value="rendah">Rendah</option>
                      <option value="sederhana">Sederhana</option>
                      <option value="tinggi">Tinggi</option>
                      <option value="kritikal">Kritikal</option>
                    </select>
                  ) : (
                    <span className={`cloudpeak-badge px-4 py-2 text-sm font-medium rounded-full ${
                      syor.priority === 'kritikal' ? 'bg-red-500/20 text-red-300 border-red-500/30' :
                      syor.priority === 'tinggi' ? 'bg-orange-500/20 text-orange-300 border-orange-500/30' :
                      syor.priority === 'sederhana' ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30' :
                      'bg-green-500/20 text-green-300 border-green-500/30'
                    }`}>
                      {!syor.priority || syor.priority === '-' ? 'Tidak Berkaitan' : capitalizeWords(syor.priority)}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Jenis Pemeriksaan
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <select
                      name="pemeriksaan_type"
                      value={formData.pemeriksaan_type}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    >
                      <option value="mata_pelajaran">Mata Pelajaran</option>
                      <option value="keciciran_murid">Keciciran Murid</option>
                      <option value="infrastruktur">Infrastruktur</option>
                      <option value="kualiti_guru">Kualiti Guru</option>
                      <option value="kurikulum">Kurikulum</option>
                    </select>
                  ) : (
                    <p className="text-slate-300 text-lg">
                      {!syor.pemeriksaan_type || syor.pemeriksaan_type === '-' ? 'Tidak Berkaitan' : capitalizeWords(syor.pemeriksaan_type.replace('_', ' '))}
                    </p>
                  )}
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Jangkaan Tarikh Akhir Tindakan
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <input
                      type="date"
                      name="due_date"
                      value={formData.due_date}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    />
                  ) : (
                    <p className="text-slate-300 text-lg">{!syor.due_date || syor.due_date === '-' ? 'Tidak Berkaitan' : formatDate(syor.due_date)}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Tarikh Akhir Maklum Balas
                  </label>
                  {isEditing && canEditBasicInfo ? (
                    <input
                      type="date"
                      name="response_deadline"
                      value={formData.response_deadline}
                      onChange={handleInputChange}
                      className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                    />
                  ) : (
                    <p className="text-slate-300 text-lg">{!syor.response_deadline || syor.response_deadline === '-' ? 'Tidak Berkaitan' : formatDate(syor.response_deadline)}</p>
                  )}
                </div>
              </div>

              {/* Action Section */}
              {showUploadReminderBanner && !isEditing && (
                <div className="border-t border-amber-500/30 pt-6 mb-2">
                  <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-4">
                    <span className="text-2xl mt-0.5">⚠️</span>
                    <div>
                      <p className="text-amber-300 font-semibold text-sm mb-1">Respon Belum Dihantar</p>
                      <p className="text-amber-200/80 text-sm">Anda telah memuat naik dokumen sokongan tetapi <strong>belum menghantar Tindakan &amp; Maklum Balas</strong>. Status &ldquo;Selesai&rdquo; tidak akan dicapture oleh sistem sehingga respon dihantar.</p>
                      <p className="text-amber-300/70 text-xs mt-2">👉 Klik butang <strong>Edit</strong> di bawah, isi status dan maklum balas, kemudian klik <strong>Simpan</strong>.</p>
                    </div>
                  </div>
                </div>
              )}

              {(canEdit || canEditTindakan) && (
                <div className="border-t border-slate-700/30 pt-8">
                  <h3 className="text-xl font-semibold text-white mb-6">
                    Tindakan &amp; Maklum Balas
                  </h3>

                  {/* VIEW MODE — admin/peneraju: per-entity summary */}
                  {!isEditing && (user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan') && (
                    <div className="space-y-3">
                      {entityLatestList.length === 0 ? (
                        <p className="text-slate-400 text-sm">Tiada maklum balas lagi.</p>
                      ) : (
                        entityLatestList.map((st) => {
                          const entityName = st.assigned_jpn
                            ? `${st.assigned_jpn.name} (${st.assigned_jpn.state})`
                            : st.assigned_department
                            ? `${st.assigned_department.name} (${st.assigned_department.code})`
                            : '-'
                          const isJpn = !!st.assigned_jpn
                          return (
                            <div key={st.id} className="bg-slate-800/40 rounded-lg border border-slate-700/40 p-4">
                              <div className="flex items-center gap-3 mb-2">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border ${isJpn ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' : 'bg-blue-500/20 text-blue-300 border-blue-500/30'}`}>
                                  {isJpn ? '🏛️' : '🏢'} {entityName}
                                </span>
                                <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${getStatusColor((st.status || 'belum_selesai') as StatusType)}`}>
                                  {getStatusText((st.status || 'belum_selesai') as StatusType)}
                                </span>
                              </div>
                              <p className="text-sm text-slate-200">
                                {!st.comments || st.comments === '-' ? <span className="text-slate-500 italic">Tiada maklum balas</span> : st.comments}
                              </p>
                              {st.updated_at && (
                                <p className="text-xs text-slate-400 mt-1.5">
                                  {formatDate(st.updated_at)} oleh {st.updater?.name || '-'}
                                </p>
                              )}
                            </div>
                          )
                        })
                      )}
                    </div>
                  )}

                  {/* VIEW MODE — penyelaras: own entity only */}
                  {!isEditing && user && user.role !== 'admin' && user.role !== 'peneraju_pemeriksaan' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-white mb-2">Status Tindakan (Anda)</label>
                        <span className={`px-3 py-1 text-sm font-medium rounded-full ${getStatusColor((userLatestStatus?.status || 'belum_selesai') as StatusType)}`}>
                          {getStatusText((userLatestStatus?.status || 'belum_selesai') as StatusType)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-white mb-2">Maklum Balas Tindakan (Anda)</label>
                        <div className="bg-slate-800/30 p-4 rounded-lg border border-slate-700/30">
                          <p className="text-slate-200">
                            {!userLatestStatus?.comments || userLatestStatus.comments === '-'
                              ? 'Belum ada maklum balas dihantar'
                              : userLatestStatus.comments}
                          </p>
                          {userLatestStatus?.updated_at && (
                            <p className="text-sm text-slate-400 mt-2">
                              Dikemas kini pada {formatDate(userLatestStatus.updated_at)} oleh {userLatestStatus.updater?.name}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* EDIT MODE — form for submitting new response */}
                  {isEditing && canEditTindakan && (
                    <div className="space-y-6">

                      {/* Admin / Peneraju — per-entity response panels */}
                      {(user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan') ? (
                        <div className="space-y-4">
                          <p className="text-sm text-slate-400">
                            Hantar respon kepada setiap JPN / Bahagian secara berasingan. Biarkan kosong untuk skip.
                          </p>
                          {entityLatestList.length === 0 ? (
                            <p className="text-slate-400 text-sm italic">Tiada entiti yang ditugaskan.</p>
                          ) : (
                            entityLatestList.map((st) => {
                              const isJpn = !!st.assigned_jpn
                              const entityKey = isJpn
                                ? `jpn-${st.assigned_jpn!.id}`
                                : `dept-${st.assigned_department!.id}`
                              const entityName = isJpn
                                ? `${st.assigned_jpn!.name} (${st.assigned_jpn!.state})`
                                : `${st.assigned_department!.name} (${st.assigned_department!.code})`
                              const resp = entityResponses[entityKey]
                              return (
                                <div key={entityKey} className="bg-slate-800/40 border border-slate-700/40 rounded-xl p-5 space-y-4">
                                  {/* Entity header */}
                                  <div className="flex items-center gap-3">
                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full border ${isJpn ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' : 'bg-blue-500/20 text-blue-300 border-blue-500/30'}`}>
                                      {isJpn ? '🏛️' : '🏢'} {entityName}
                                    </span>
                                    {/* Current status */}
                                    <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${getStatusColor((st.status || 'belum_selesai') as StatusType)}`}>
                                      Semasa: {getStatusText((st.status || 'belum_selesai') as StatusType)}
                                    </span>
                                  </div>
                                  {/* Previous comments preview */}
                                  {st.comments && st.comments !== '-' && (
                                    <div className="bg-slate-900/40 rounded-lg p-3 border-l-2 border-slate-600">
                                      <p className="text-xs text-slate-400 mb-1">Respon terakhir dari {st.updater?.name || 'penyelaras'}:</p>
                                      <p className="text-sm text-slate-300 line-clamp-2">{st.comments}</p>
                                    </div>
                                  )}
                                  {/* New response fields */}
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div>
                                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Status Baharu</label>
                                      <select
                                        value={resp?.status || ''}
                                        onChange={e => updateEntityResponse(entityKey, 'status', e.target.value)}
                                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                      >
                                        <option value="">— Tidak ubah —</option>
                                        <option value="belum_selesai">Belum Selesai</option>
                                        <option value="dalam_tindakan">Dalam Tindakan</option>
                                        <option value="selesai">Selesai</option>
                                      </select>
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Respon / Catatan Baharu <span className="text-slate-500">(biarkan kosong untuk skip)</span></label>
                                      <textarea
                                        value={resp?.comments || ''}
                                        onChange={e => updateEntityResponse(entityKey, 'comments', e.target.value)}
                                        rows={3}
                                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-white placeholder-slate-500 focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                                        placeholder={`Masukkan respon untuk ${entityName}...`}
                                      />
                                    </div>
                                  </div>
                                </div>
                              )
                            })
                          )}
                        </div>
                      ) : (
                        /* Penyelaras — single response for own entity */
                        <div className="space-y-4">
                          <div>
                            <label className="block text-sm font-medium text-white mb-3">Status Tindakan (Hantar Baharu)</label>
                            <select
                              name="tindakan_status"
                              value={formData.tindakan_status}
                              onChange={handleInputChange}
                              className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white"
                            >
                              <option value="belum_selesai">Belum Selesai</option>
                              <option value="dalam_tindakan">Dalam Tindakan</option>
                              <option value="selesai">Selesai</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-white mb-3">Maklum Balas Tindakan</label>
                            <textarea
                              name="tindakan_comments"
                              value={formData.tindakan_comments}
                              onChange={handleInputChange}
                              rows={4}
                              className="w-full px-4 py-3 bg-slate-700 border border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-white placeholder-slate-400"
                              placeholder="Masukkan maklum balas tindakan yang telah diambil..."
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {!canEditTindakan && !isEditing && (
                    <p className="text-xs text-amber-300 mt-2">
                      💡 Hanya penyelaras bahagian/JPN yang ditugaskan boleh mengedit maklum balas tindakan
                    </p>
                  )}
                </div>
              )}

              {/* Document Section */}
              <div className="border-t border-slate-700/30 pt-8">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xl font-semibold text-white">
                    Dokumen Sokongan
                  </h3>
                  {canUploadDocuments && (
                    <span className="text-sm text-blue-400">
                      Boleh muat naik dokumen PDF
                    </span>
                  )}
                </div>

                {/* Upload section for penyelaras */}
                {canUploadDocuments && (
                  <div className="mb-6">
                    <DocumentUpload
                      syorId={syorId}
                      onUploadSuccess={handleDocumentUpload}
                    />
                    {showUploadReminderBanner && (
                      <p className="mt-2 text-xs text-amber-400 flex items-center gap-1.5">
                        <span>⚠️</span>
                        <span>Dokumen berjaya dimuat naik. Sila isi <strong>Tindakan &amp; Maklum Balas</strong> dan klik Simpan untuk rekodkan status anda.</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Document list */}
                <DocumentList
                  documents={documents}
                  onDocumentDeleted={handleDocumentDeleted}
                  canDelete={user?.role === 'admin'}
                  userRole={user?.role}
                  userDeptId={user?.department_id}
                  userJpnId={user?.jpn_id}
                />
              </div>

              {/* Status History */}
              {syor.status_tracking && syor.status_tracking.length > 0 && (
                <div className="border-t border-slate-700/30 pt-8">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xl font-semibold text-white">Sejarah Tindakan</h3>
                    {canDeleteHistory && (
                      <p className="text-xs text-slate-400">
                        Klik ikon 🗑️ untuk memadam rekod
                      </p>
                    )}
                  </div>
                  <div className="space-y-4">
                    {syor.status_tracking.filter((status) => {
                      // Admin & peneraju see all entries
                      if (!user) return false
                      if (user.role === 'admin' || user.role === 'peneraju_pemeriksaan') return true
                      // Penyelaras bahagian — only their department's entries
                      if (user.role === 'penyelaras_bahagian') return status.assigned_department?.id === user.department_id
                      // Penyelaras JPN/JNN — only their JPN's entries (JNN: all JPNs in zone)
                      if (user.role === 'penyelaras_jpn' || user.role === 'penyelaras_jnn') {
                        const ids = (user.role === 'penyelaras_jnn' && jnnZoneJpnIdsRef.current.length > 0) ? jnnZoneJpnIdsRef.current : [user.jpn_id]
                        return ids.includes(status.assigned_jpn?.id)
                      }
                      return true
                    }).map((status) => (
                      <div key={status.id} className="flex items-start gap-4 p-4 bg-slate-800/30 rounded-lg border border-slate-700/30">
                        <div className="flex-shrink-0">
                          <span 
                            className={`px-3 py-1 text-xs font-medium rounded-full ${getStatusColor((status.status || 'belum_selesai') as StatusType)}`}
                          >
                            {getStatusText((status.status || 'belum_selesai') as StatusType)}
                          </span>
                        </div>
                        <div className="flex-1">
                          {/* Target label — which Bahagian/JPN this entry belongs to */}
                          {(status.assigned_department || status.assigned_jpn) && (
                            <div className="mb-1.5">
                              {status.assigned_department && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-500/20 text-blue-300 text-xs rounded-full border border-blue-500/30">
                                  🏢 {status.assigned_department.name} ({status.assigned_department.code})
                                </span>
                              )}
                              {status.assigned_jpn && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/20 text-purple-300 text-xs rounded-full border border-purple-500/30">
                                  🏛️ {status.assigned_jpn.name} ({status.assigned_jpn.state})
                                </span>
                              )}
                            </div>
                          )}
                          <RichTextRenderer text={status.comments || ''} className="text-slate-200" />
                          <p className="text-xs text-slate-400 mt-1">
                            {formatDate(status.updated_at)} oleh {status.updater?.name}
                            {(() => {
                              if (status.updater?.department) {
                                return ` dari ${status.updater.department.name} (${status.updater.department.code})`
                              }
                              if (status.updater?.jpn) {
                                return ` dari ${status.updater.jpn.name}`
                              }
                              if (status.updater?.sector) {
                                return ` dari ${status.updater.sector}`
                              }
                              return ''
                            })()}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-xs text-gray-500">
                            Wajaran: {status.weight}
                          </div>
                          {canDeleteHistory && (
                            <button
                              onClick={() => handleDeleteHistory(status.id)}
                              disabled={deleting === status.id}
                              className="text-red-500 hover:text-red-700 transition-colors p-1 hover:bg-red-50 rounded"
                              title="Padam rekod sejarah"
                            >
                              {deleting === status.id ? (
                                <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin"></div>
                              ) : (
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-8 max-w-md w-full mx-4 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-500/20 rounded-full">
                <svg className="w-6 h-6 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-white">Padam Syor?</h3>
            </div>
            
            <div className="mb-6">
              <p className="text-slate-300 mb-2">
                Adakah anda pasti untuk memadam Perakuan Menteri ini?
              </p>
              <p className="text-sm text-red-400 font-medium">
                ⚠️ Tindakan ini tidak boleh dibatalkan!
              </p>
              <div className="mt-4 p-3 bg-slate-700/50 rounded-lg border border-slate-600">
                <p className="text-sm text-slate-400">Perakuan Menteri yang akan dipadam:</p>
                <p className="text-white font-medium mt-1">{syor?.title}</p>
              </div>
              <div className="mt-3 text-xs text-slate-400">
                <p>Data yang akan dipadam:</p>
                <ul className="list-disc list-inside ml-2 mt-1">
                  <li>Perakuan Menteri ini</li>
                  <li>Semua sejarah tindakan</li>
                  <li>Semua notifikasi berkaitan</li>
                  <li>Semua dokumen berkaitan</li>
                </ul>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="flex-1 px-6 py-3 border border-slate-500 text-slate-300 rounded-lg hover:bg-slate-600/30 transition-all font-medium disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={handleDeleteSyor}
                disabled={isDeleting}
                className="flex-1 px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isDeleting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Memadam...
                  </>
                ) : (
                  <>
                    🗑️ Ya, Padam
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}