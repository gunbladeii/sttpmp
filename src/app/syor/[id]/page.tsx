'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import DocumentUpload from '@/components/DocumentUpload'
import DocumentList from '@/components/DocumentList'
import RichTextRenderer from '@/components/RichTextRenderer'
import { formatDate, capitalizeWords } from '@/lib/utils'
import { AlertTriangle, ArrowLeft, FileX, Pencil, Save, Search, Trash2 } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Field, Input, Select, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, Skeleton } from '@/components/ui/page'
import { EntityChip } from '@/components/syor/syor-ui'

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
      <div className="min-h-screen overflow-x-clip">
        <DashboardHeader />
        <PageContainer>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="mt-4 h-8 w-2/3" />
          <Skeleton className="mt-2 h-4 w-80" />
          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Skeleton className="h-48 rounded-xl" />
              <Skeleton className="h-64 rounded-xl" />
            </div>
            <Skeleton className="h-80 rounded-xl" />
          </div>
          <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted">
            <Spinner /> {authLoading ? 'Mengesahkan pengguna…' : 'Memuat butiran Perakuan Menteri…'}
          </p>
        </PageContainer>
      </div>
    )
  }

  if (error && !syor) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6">
          <Alert tone="bad" title="Ralat memuat syor">{error}</Alert>
          <Button variant="secondary" className="mt-4 w-full" onClick={() => router.back()}>
            <ArrowLeft aria-hidden="true" /> Kembali
          </Button>
        </div>
      </div>
    )
  }

  if (!syor) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <EmptyState
          icon={<FileX />}
          title="Syor tidak dijumpai"
          action={<Button variant="secondary" onClick={() => router.back()}><ArrowLeft aria-hidden="true" /> Kembali</Button>}
        />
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

  // ── presentation-only values ──
  const editingBasic = isEditing && canEditBasicInfo
  const notSet = <span className="text-ink-faint">Tidak berkaitan</span>
  const statusOf = (s?: string) => (s || 'belum_selesai') as StatusType
  const dotFor = (s?: string) => (s === 'selesai' ? 'bg-ok' : s === 'dalam_tindakan' ? 'bg-warn' : 'bg-bad')
  const entityLabel = (st: NonNullable<typeof latestStatus>) =>
    st.assigned_jpn
      ? `${st.assigned_jpn.name} (${st.assigned_jpn.state})`
      : st.assigned_department
      ? `${st.assigned_department.name} (${st.assigned_department.code})`
      : '-'
  const daysToResponse = syor.response_deadline && syor.response_deadline !== '-'
    ? Math.ceil((new Date(syor.response_deadline).getTime() - Date.now()) / 86_400_000)
    : null
  const isAdminOrPeneraju = user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan'
  const visibleHistory = (syor.status_tracking || []).filter((status) => {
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
  })
  const fieldBox = 'w-full rounded-lg border border-line-strong bg-sunken px-3 py-2 text-[0.9375rem] text-ink placeholder:text-ink-faint outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft'

  return (
    <div className="min-h-screen overflow-x-clip">
      <DashboardHeader />
      <PageContainer>
        <button
          type="button"
          onClick={() => router.back()}
          className="mb-4 inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke senarai Perakuan Menteri
        </button>

        {/* Header */}
        <div className="relative mb-5">
          <div aria-hidden="true" className="pointer-events-none absolute -top-20 left-1/4 h-48 w-[32rem] rounded-full bg-brand/15 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={overallStatus} />
                {totalEntities > 0 && (
                  <Badge tone="neutral" className="tabular">{selesaiCount}/{totalEntities} JPN/Bahagian selesai</Badge>
                )}
                {daysToResponse !== null && overallStatus !== 'selesai' && daysToResponse <= 7 && (
                  <Badge tone={daysToResponse < 0 ? 'bad' : 'warn'} dot className="tabular">
                    {daysToResponse < 0 ? `Maklum balas lewat ${Math.abs(daysToResponse)} hari` : daysToResponse === 0 ? 'Maklum balas hari ini' : `Maklum balas ${daysToResponse} hari lagi`}
                  </Badge>
                )}
              </div>
              <h1 className="text-[1.5rem] font-semibold leading-snug tracking-tight text-ink">
                {!syor.title || syor.title === '-' ? 'Tidak Berkaitan' : syor.title}
              </h1>
              <p className="mt-1 text-[0.8125rem] text-ink-muted">
                Dicipta pada {formatDate(syor.created_at)} oleh <span className="text-ink">{syor.creator?.name}</span>
              </p>
            </div>

            {canEdit && (
              <div className="flex flex-wrap gap-2">
                {!isEditing ? (
                  <>
                    <Button onClick={() => setIsEditing(true)}>
                      <Pencil aria-hidden="true" /> Edit Perakuan Menteri
                    </Button>
                    {/* Admin-only delete button */}
                    {user?.role === 'admin' && (
                      <Button variant="danger" onClick={() => setShowDeleteConfirm(true)} title="Hanya admin boleh memadam Perakuan Menteri">
                        <Trash2 aria-hidden="true" /> Padam
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <Button variant="secondary" onClick={() => { setIsEditing(false); setEntityResponses({}) }}>
                      Batal
                    </Button>
                    <Button onClick={handleSave} disabled={saving}>
                      {saving ? <><Spinner /> Menyimpan…</> : <><Save aria-hidden="true" /> Simpan</>}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Error/Success Messages */}
        {error && <Alert tone="bad" className="mb-4">{error}</Alert>}
        {success && <Alert tone="ok" className="mb-4">{success}</Alert>}
        {isEditing && (
          <Alert tone="info" className="mb-4">Mod edit aktif. Klik <strong>Simpan</strong> di atas apabila selesai.</Alert>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          {/* ── Main column ── */}
          <div className="min-w-0 space-y-4 lg:col-span-2">
            {/* Kandungan syor */}
            <Card>
              <CardHeader title="Kandungan syor" description="Perakuan Menteri" />
              <CardBody className="space-y-4">
                {editingBasic && (
                  <Field label="Nama pemeriksaan" htmlFor="pemeriksaan-search">
                    <div className="relative">
                      <Input
                        id="pemeriksaan-search"
                        icon={<Search />}
                        value={pemeriksaanSearch}
                        onChange={(e) => {
                          setPemeriksaanSearch(e.target.value)
                          setShowPemeriksaanDropdown(true)
                        }}
                        onFocus={() => setShowPemeriksaanDropdown(true)}
                        placeholder="Cari nama pemeriksaan…"
                        autoComplete="off"
                      />
                      {showPemeriksaanDropdown && filteredPemeriksaan.length > 0 && (
                        <div className="absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-line bg-raised shadow-2xl">
                          {filteredPemeriksaan.map((item, index) => (
                            <button
                              key={index}
                              type="button"
                              onClick={() => handlePemeriksaanSelect(item.NamaPemeriksaan)}
                              className="block w-full border-b border-line px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-sunken"
                            >
                              <div className="text-[0.875rem] font-medium text-ink">{item.NamaPemeriksaan}</div>
                              <div className="mt-0.5 text-xs text-ink-muted">Tahun: {item.Tahun}</div>
                            </button>
                          ))}
                        </div>
                      )}
                      {showPemeriksaanDropdown && filteredPemeriksaan.length === 0 && pemeriksaanSearch && (
                        <div className="absolute z-40 mt-1.5 w-full rounded-xl border border-line bg-raised p-3 text-[0.8125rem] text-ink-muted shadow-2xl">
                          Tiada pemeriksaan dijumpai untuk &quot;{pemeriksaanSearch}&quot;
                        </div>
                      )}
                    </div>
                  </Field>
                )}
                {editingBasic ? (
                  <Field label="Kandungan syor" htmlFor="syor-description">
                    <textarea
                      id="syor-description"
                      name="description"
                      value={formData.description.replace(/<[^>]+>/g, '')}
                      onChange={handleInputChange}
                      rows={6}
                      className={`${fieldBox} rich-text-content min-h-32`}
                      placeholder="Masukkan kandungan syor…"
                    />
                  </Field>
                ) : (
                  <div
                    className="rich-text-content leading-relaxed text-ink"
                    dangerouslySetInnerHTML={{ __html: (!syor.description || syor.description === '-' || syor.description === '<p>-</p>' || syor.description === '<p></p>' || syor.description.trim() === '') ? '<p>Tidak Berkaitan</p>' : syor.description }}
                  />
                )}
              </CardBody>
            </Card>

            {/* Action Section */}
            {showUploadReminderBanner && !isEditing && (
              <Alert tone="warn" title="Respon belum dihantar">
                Anda telah memuat naik dokumen sokongan tetapi <strong>belum menghantar Tindakan &amp; Maklum Balas</strong>. Status &ldquo;Selesai&rdquo; tidak akan direkodkan oleh sistem sehingga respon dihantar.
                <span className="mt-1.5 block text-xs opacity-80">Klik butang <strong>Edit</strong> di atas, isi status dan maklum balas, kemudian klik <strong>Simpan</strong>.</span>
              </Alert>
            )}

            {(canEdit || canEditTindakan) && (
              <Card>
                <CardHeader
                  title="Tindakan & maklum balas"
                  description={isAdminOrPeneraju ? 'Respons terkini setiap JPN / Bahagian yang ditugaskan' : 'Respons terkini bagi unit anda'}
                />
                <CardBody>
                  {/* VIEW MODE — admin/peneraju: per-entity summary */}
                  {!isEditing && isAdminOrPeneraju && (
                    <div className="space-y-2.5">
                      {entityLatestList.length === 0 ? (
                        <p className="text-[0.8125rem] text-ink-muted">Tiada maklum balas lagi.</p>
                      ) : (
                        entityLatestList.map((st) => (
                          <div key={st.id} className="rounded-lg border border-line bg-sunken/60 p-3.5">
                            <div className="mb-1.5 flex flex-wrap items-center gap-2">
                              <EntityChip name={entityLabel(st)} type={st.assigned_jpn ? 'jpn' : 'bahagian'} />
                              <StatusBadge status={statusOf(st.status)} />
                            </div>
                            <p className="text-[0.875rem] text-ink">
                              {!st.comments || st.comments === '-' ? <span className="italic text-ink-faint">Tiada maklum balas</span> : st.comments}
                            </p>
                            {st.updated_at && (
                              <p className="mt-1.5 text-xs text-ink-muted">{formatDate(st.updated_at)} oleh {st.updater?.name || '-'}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* VIEW MODE — penyelaras: own entity only */}
                  {!isEditing && user && !isAdminOrPeneraju && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[0.8125rem] font-medium text-ink-muted">Status tindakan anda:</span>
                        <StatusBadge status={statusOf(userLatestStatus?.status)} />
                      </div>
                      <div className="rounded-lg border border-line bg-sunken/60 p-3.5">
                        <p className="text-[0.875rem] text-ink">
                          {!userLatestStatus?.comments || userLatestStatus.comments === '-'
                            ? <span className="italic text-ink-faint">Belum ada maklum balas dihantar</span>
                            : userLatestStatus.comments}
                        </p>
                        {userLatestStatus?.updated_at && (
                          <p className="mt-1.5 text-xs text-ink-muted">
                            Dikemas kini pada {formatDate(userLatestStatus.updated_at)} oleh {userLatestStatus.updater?.name}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* EDIT MODE — form for submitting new response */}
                  {isEditing && canEditTindakan && (
                    isAdminOrPeneraju ? (
                      /* Admin / Peneraju — per-entity response panels */
                      <div className="space-y-3">
                        <p className="text-[0.8125rem] text-ink-muted">
                          Hantar respon kepada setiap JPN / Bahagian secara berasingan. Biarkan kosong untuk langkau.
                        </p>
                        {entityLatestList.length === 0 ? (
                          <p className="text-[0.8125rem] italic text-ink-faint">Tiada entiti yang ditugaskan.</p>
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
                              <div key={entityKey} className="space-y-3 rounded-xl border border-line bg-sunken/60 p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <EntityChip name={entityName} type={isJpn ? 'jpn' : 'bahagian'} />
                                  <span className="text-xs text-ink-muted">Semasa:</span>
                                  <StatusBadge status={statusOf(st.status)} />
                                </div>
                                {st.comments && st.comments !== '-' && (
                                  <div className="rounded-lg border-l-2 border-line-strong bg-panel px-3 py-2">
                                    <p className="mb-0.5 text-xs text-ink-muted">Respon terakhir daripada {st.updater?.name || 'penyelaras'}:</p>
                                    <p className="line-clamp-2 text-[0.8125rem] text-ink">{st.comments}</p>
                                  </div>
                                )}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                  <Field label="Status baharu" htmlFor={`st-${entityKey}`}>
                                    <Select
                                      id={`st-${entityKey}`}
                                      value={resp?.status || ''}
                                      onChange={e => updateEntityResponse(entityKey, 'status', e.target.value)}
                                      className="h-10"
                                    >
                                      <option value="">— Tidak ubah —</option>
                                      <option value="belum_selesai">Belum Selesai</option>
                                      <option value="dalam_tindakan">Dalam Tindakan</option>
                                      <option value="selesai">Selesai</option>
                                    </Select>
                                  </Field>
                                  <div className="sm:col-span-2">
                                    <Field label="Respon / catatan baharu" htmlFor={`cm-${entityKey}`} aside={<span className="text-xs text-ink-faint">kosong = langkau</span>}>
                                      <textarea
                                        id={`cm-${entityKey}`}
                                        value={resp?.comments || ''}
                                        onChange={e => updateEntityResponse(entityKey, 'comments', e.target.value)}
                                        rows={3}
                                        className={`${fieldBox} resize-none text-[0.875rem]`}
                                        placeholder={`Masukkan respon untuk ${entityName}…`}
                                      />
                                    </Field>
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
                        <Field label="Status tindakan (hantar baharu)" htmlFor="tindakan_status">
                          <Select id="tindakan_status" name="tindakan_status" value={formData.tindakan_status} onChange={handleInputChange}>
                            <option value="belum_selesai">Belum Selesai</option>
                            <option value="dalam_tindakan">Dalam Tindakan</option>
                            <option value="selesai">Selesai</option>
                          </Select>
                        </Field>
                        <Field label="Maklum balas tindakan" htmlFor="tindakan_comments">
                          <textarea
                            id="tindakan_comments"
                            name="tindakan_comments"
                            value={formData.tindakan_comments}
                            onChange={handleInputChange}
                            rows={5}
                            className={fieldBox}
                            placeholder="Masukkan maklum balas tindakan yang telah diambil…"
                          />
                        </Field>
                      </div>
                    )
                  )}

                  {!canEditTindakan && !isEditing && (
                    <p className="mt-3 text-xs text-ink-muted">
                      Hanya penyelaras Bahagian/JPN yang ditugaskan boleh mengedit maklum balas tindakan.
                    </p>
                  )}
                </CardBody>
              </Card>
            )}

            {/* Document Section */}
            <Card>
              <CardHeader
                title="Dokumen sokongan"
                description={canUploadDocuments ? 'Boleh muat naik dokumen PDF' : undefined}
              />
              <CardBody>
                {/* Upload section for penyelaras */}
                {canUploadDocuments && (
                  <div className="mb-4">
                    <DocumentUpload syorId={syorId} onUploadSuccess={handleDocumentUpload} />
                    {showUploadReminderBanner && (
                      <p className="mt-2 text-xs text-warn-ink">
                        Dokumen berjaya dimuat naik. Sila isi <strong>Tindakan &amp; Maklum Balas</strong> dan klik Simpan untuk merekodkan status anda.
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
              </CardBody>
            </Card>

            {/* Status History — timeline */}
            {syor.status_tracking && syor.status_tracking.length > 0 && (
              <Card>
                <CardHeader
                  title="Sejarah tindakan"
                  description={`${visibleHistory.length} rekod`}
                  action={canDeleteHistory ? <span className="text-xs text-ink-muted">Admin/peneraju boleh padam rekod</span> : undefined}
                />
                <CardBody>
                  <ol className="relative space-y-4 border-l border-line pl-6">
                    {visibleHistory.map((status) => (
                      <li key={status.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={`absolute -left-[1.875rem] top-1 size-3 rounded-full ring-4 ring-panel ${dotFor(status.status)}`}
                        />
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={statusOf(status.status)} />
                            {status.assigned_department && (
                              <EntityChip name={`${status.assigned_department.name} (${status.assigned_department.code})`} type="bahagian" />
                            )}
                            {status.assigned_jpn && (
                              <EntityChip name={`${status.assigned_jpn.name} (${status.assigned_jpn.state})`} type="jpn" />
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="tabular text-xs text-ink-faint">Wajaran {status.weight}</span>
                            {canDeleteHistory && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-7 text-ink-faint hover:bg-bad-soft hover:text-bad-ink"
                                onClick={() => handleDeleteHistory(status.id!)}
                                disabled={deleting === status.id}
                                title="Padam rekod sejarah"
                                aria-label="Padam rekod sejarah"
                              >
                                {deleting === status.id ? <Spinner /> : <Trash2 aria-hidden="true" />}
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 text-[0.875rem] text-ink">
                          <RichTextRenderer text={status.comments || ''} className="text-ink" />
                        </div>
                        <p className="mt-1 text-xs text-ink-muted">
                          {formatDate(status.updated_at)} oleh <span className="text-ink">{status.updater?.name}</span>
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
                      </li>
                    ))}
                  </ol>
                </CardBody>
              </Card>
            )}
          </div>

          {/* ── Side column ── */}
          <aside className="space-y-4 lg:sticky lg:top-[4.5rem] lg:self-start">
            {/* Kemajuan entiti */}
            {totalEntities > 0 && (
              <Card>
                <CardHeader title="Kemajuan" description="Status terkini setiap JPN / Bahagian" />
                <CardBody>
                  <div className="flex items-baseline justify-between">
                    <span className="tabular text-[1.75rem] font-semibold leading-none text-ink">
                      {Math.round((selesaiCount / totalEntities) * 100)}%
                    </span>
                    <span className="tabular text-xs text-ink-muted">{selesaiCount} daripada {totalEntities} selesai</span>
                  </div>
                  <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    {(['selesai', 'dalam_tindakan', 'belum_selesai'] as const).map((k) => {
                      const n = entityLatestList.filter(s => statusOf(s.status) === k).length
                      return n ? <div key={k} className={dotFor(k)} style={{ width: `${(n / totalEntities) * 100}%` }} /> : null
                    })}
                  </div>
                  <ul className="mt-4 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {entityLatestList.map((st) => (
                      <li key={st.id} className="flex items-center justify-between gap-2 text-[0.8125rem]">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={`size-2 shrink-0 rounded-full ${dotFor(st.status)}`} aria-hidden="true" />
                          <span className="truncate text-ink" title={entityLabel(st)}>
                            {st.assigned_jpn?.name || st.assigned_department?.name || '-'}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {statusOf(st.status) === 'selesai' ? 'Selesai' : statusOf(st.status) === 'dalam_tindakan' ? 'Dalam tindakan' : 'Belum'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            )}

            {/* Butiran */}
            <Card>
              <CardHeader title="Butiran" />
              <CardBody>
                <dl className="space-y-4 text-[0.875rem]">
                  <div>
                    <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">Bahagian</dt>
                    <dd className="text-ink">
                      {editingBasic ? (
                        <Select name="assigned_to_department" value={formData.assigned_to_department} onChange={handleInputChange} aria-label="Bahagian" className="h-10">
                          <option value="">Pilih Bahagian</option>
                          {departments.map((dept) => (
                            <option key={dept.id} value={dept.id}>{dept.name} ({dept.code})</option>
                          ))}
                        </Select>
                      ) : syor.departments && syor.departments.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {syor.departments.map((dept: any, index: number) => (
                            <EntityChip key={dept.id || index} name={`${dept.name} (${dept.code})`} />
                          ))}
                        </div>
                      ) : notSet}
                    </dd>
                  </div>
                  <div>
                    <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">JPN</dt>
                    <dd className="text-ink">
                      {editingBasic ? (
                        <Select name="assigned_to_jpn" value={formData.assigned_to_jpn} onChange={handleInputChange} aria-label="JPN" className="h-10">
                          <option value="">Pilih JPN</option>
                          {jpns.map((jpn) => (
                            <option key={jpn.id} value={jpn.id}>{jpn.name} ({jpn.state})</option>
                          ))}
                        </Select>
                      ) : syor.jpns && syor.jpns.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {syor.jpns.map((jpn: any, index: number) => (
                            <EntityChip key={jpn.id || index} name={`${jpn.name} (${jpn.state})`} />
                          ))}
                        </div>
                      ) : notSet}
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">Keutamaan</dt>
                      <dd>
                        {editingBasic ? (
                          <Select name="priority" value={formData.priority} onChange={handleInputChange} aria-label="Keutamaan" className="h-10">
                            <option value="rendah">Rendah</option>
                            <option value="sederhana">Sederhana</option>
                            <option value="tinggi">Tinggi</option>
                            <option value="kritikal">Kritikal</option>
                          </Select>
                        ) : !syor.priority || syor.priority === '-' ? notSet : (
                          <Badge tone={syor.priority === 'kritikal' ? 'bad' : syor.priority === 'tinggi' ? 'warn' : 'neutral'} dot>
                            {capitalizeWords(syor.priority)}
                          </Badge>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">Jenis pemeriksaan</dt>
                      <dd className="text-ink">
                        {editingBasic ? (
                          <Select name="pemeriksaan_type" value={formData.pemeriksaan_type} onChange={handleInputChange} aria-label="Jenis pemeriksaan" className="h-10">
                            <option value="mata_pelajaran">Mata Pelajaran</option>
                            <option value="keciciran_murid">Keciciran Murid</option>
                            <option value="infrastruktur">Infrastruktur</option>
                            <option value="kualiti_guru">Kualiti Guru</option>
                            <option value="kurikulum">Kurikulum</option>
                          </Select>
                        ) : !syor.pemeriksaan_type || syor.pemeriksaan_type === '-' ? notSet : capitalizeWords(syor.pemeriksaan_type.replace('_', ' '))}
                      </dd>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">Tarikh akhir maklum balas</dt>
                      <dd className="tabular text-ink">
                        {editingBasic ? (
                          <input type="date" name="response_deadline" value={formData.response_deadline} onChange={handleInputChange} aria-label="Tarikh akhir maklum balas" className={`${fieldBox} h-10`} />
                        ) : !syor.response_deadline || syor.response_deadline === '-' ? notSet : formatDate(syor.response_deadline)}
                      </dd>
                    </div>
                    <div>
                      <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">Jangkaan tarikh akhir tindakan</dt>
                      <dd className="tabular text-ink">
                        {editingBasic ? (
                          <input type="date" name="due_date" value={formData.due_date} onChange={handleInputChange} aria-label="Jangkaan tarikh akhir tindakan" className={`${fieldBox} h-10`} />
                        ) : !syor.due_date || syor.due_date === '-' ? notSet : formatDate(syor.due_date)}
                      </dd>
                    </div>
                  </div>
                  <div className="border-t border-line pt-3">
                    <dt className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">ID rujukan</dt>
                    <dd className="break-all font-mono text-xs text-ink-muted">{syor.id}</dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
          </aside>
        </div>
      </PageContainer>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !isDeleting && setShowDeleteConfirm(false)} />
          <div className="relative w-full max-w-md rounded-2xl border border-line bg-raised p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-bad-soft text-bad-ink">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </div>
              <h3 id="delete-title" className="text-lg font-semibold text-ink">Padam Perakuan Menteri?</h3>
            </div>
            <p className="text-[0.875rem] text-ink-muted">Adakah anda pasti untuk memadam Perakuan Menteri ini?</p>
            <p className="mt-1 text-[0.8125rem] font-medium text-bad-ink">Tindakan ini tidak boleh dibatalkan.</p>
            <div className="mt-4 rounded-lg border border-line bg-sunken p-3">
              <p className="text-xs text-ink-muted">Perakuan Menteri yang akan dipadam:</p>
              <p className="mt-1 font-medium text-ink">{syor?.title}</p>
            </div>
            <div className="mt-3 text-xs text-ink-muted">
              <p>Data yang akan dipadam:</p>
              <ul className="mt-1 ml-2 list-inside list-disc">
                <li>Perakuan Menteri ini</li>
                <li>Semua sejarah tindakan</li>
                <li>Semua notifikasi berkaitan</li>
                <li>Semua dokumen berkaitan</li>
              </ul>
            </div>
            <div className="mt-6 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}>
                Batal
              </Button>
              <Button variant="danger" className="flex-1" onClick={handleDeleteSyor} disabled={isDeleting}>
                {isDeleting ? <><Spinner /> Memadam…</> : <><Trash2 aria-hidden="true" /> Ya, padam</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}