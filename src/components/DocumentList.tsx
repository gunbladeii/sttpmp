'use client';

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuthSimple';

interface Document {
  id: string;
  fileName: string;
  fileSize: number;
  googleDriveLink: string;
  uploadedAt: string;
  uploader?: {
    name: string;
  };
  department?: { id: string; name: string; code: string } | null;
  jpn?: { id: string; name: string; state: string } | null;
}

interface DocumentListProps {
  documents: Document[];
  onDocumentDeleted: (documentId: string) => void;
  canDelete: boolean;
  userRole?: string;
  userDeptId?: string | null;
  userJpnId?: string | null;
}

export default function DocumentList({ documents, onDocumentDeleted, canDelete, userRole, userDeptId, userJpnId }: DocumentListProps) {
  const { user } = useAuth();
  const [deleting, setDeleting] = useState<string | null>(null);

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ms-MY', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleDelete = async (documentId: string) => {
    if (!confirm('Adakah anda pasti untuk memadam dokumen ini?')) return;

    setDeleting(documentId);

    try {
      if (!user) {
        alert('Sila log masuk semula');
        return;
      }

      const response = await fetch(`/api/upload-document?documentId=${documentId}&userEmail=${encodeURIComponent(user.email)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Gagal memadam dokumen');
      }

      onDocumentDeleted(documentId);

    } catch (error) {
      console.error('Delete error:', error);
      alert('Ralat semasa memadam dokumen');
    } finally {
      setDeleting(null);
    }
  };

  // Determine which documents this user can see
  const isPeneraju = userRole === 'admin' || userRole === 'peneraju_pemeriksaan' || userRole === 'pemantau';
  const isPenyelarasBahagian = userRole === 'penyelaras_bahagian';
  const isPenyelarasJPN = userRole === 'penyelaras_jpn' || userRole === 'penyelaras_jnn';

  // Filter documents based on role
  let visibleDocs = documents;
  if (isPenyelarasBahagian) {
    // Penyelaras Bahagian: see their dept docs + general docs (no dept/jpn)
    visibleDocs = documents.filter(d =>
      (!d.department && !d.jpn) ||
      (d.department?.id === userDeptId)
    );
  } else if (isPenyelarasJPN) {
    // Penyelaras JPN/JNN: see their jpn docs + general docs
    visibleDocs = documents.filter(d =>
      (!d.department && !d.jpn) ||
      (d.jpn?.id === userJpnId)
    );
  }

  if (visibleDocs.length === 0) {
    return (
      <div className="text-center py-8 text-ink-muted">
        <svg className="w-12 h-12 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <p>Tiada dokumen sokongan dimuat naik</p>
      </div>
    );
  }

  // For admin/peneraju: group documents by pihak
  if (isPeneraju) {
    // Separate into general, by-dept, by-jpn
    const generalDocs = visibleDocs.filter(d => !d.department && !d.jpn);
    
    // Group by dept
    const deptMap = new Map<string, { label: string; docs: Document[] }>();
    visibleDocs.filter(d => d.department).forEach(d => {
      const key = d.department!.id;
      if (!deptMap.has(key)) {
        deptMap.set(key, { label: `${d.department!.name} (${d.department!.code})`, docs: [] });
      }
      deptMap.get(key)!.docs.push(d);
    });

    // Group by jpn
    const jpnMap = new Map<string, { label: string; docs: Document[] }>();
    visibleDocs.filter(d => d.jpn).forEach(d => {
      const key = d.jpn!.id;
      if (!jpnMap.has(key)) {
        jpnMap.set(key, { label: `JPN ${d.jpn!.state} — ${d.jpn!.name}`, docs: [] });
      }
      jpnMap.get(key)!.docs.push(d);
    });

    const groups: Array<{ label: string; color: string; docs: Document[] }> = [];
    if (generalDocs.length > 0) groups.push({ label: 'Dokumen Am', color: 'text-ink-muted border-line', docs: generalDocs });
    deptMap.forEach(v => groups.push({ label: v.label, color: 'text-brand-ink border-line', docs: v.docs }));
    jpnMap.forEach(v => groups.push({ label: v.label, color: 'text-brand-ink border-line', docs: v.docs }));

    return (
      <div className="space-y-6">
        {groups.map(group => (
          <div key={group.label}>
            <h4 className={`text-xs font-semibold uppercase tracking-wider mb-3 pb-2 border-b ${group.color}`}>
              {group.label}
            </h4>
            <div className="space-y-3">
              {group.docs.map(doc => (
                <DocRow key={doc.id} doc={doc} canDelete={canDelete} deleting={deleting} onDelete={handleDelete} formatFileSize={formatFileSize} formatDate={formatDate} />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // For penyelaras: flat list (already filtered to their own docs)
  return (
    <div className="space-y-3">
      {visibleDocs.map(doc => (
        <DocRow key={doc.id} doc={doc} canDelete={canDelete} deleting={deleting} onDelete={handleDelete} formatFileSize={formatFileSize} formatDate={formatDate} />
      ))}
    </div>
  );
}

function DocRow({ doc, canDelete, deleting, onDelete, formatFileSize, formatDate }: {
  doc: Document;
  canDelete: boolean;
  deleting: string | null;
  onDelete: (id: string) => void;
  formatFileSize: (b: number) => string;
  formatDate: (s: string) => string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 p-3.5 bg-sunken/60 rounded-lg border border-line">
      <div className="flex min-w-0 flex-1 items-center space-x-3">
        <div className="flex-shrink-0">
          <svg className="w-8 h-8 text-bad" fill="currentColor" viewBox="0 0 24 24">
            <path d="M14,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V8L14,2M18,20H6V4H13V9H18V20Z" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="break-all text-sm font-medium text-ink">{doc.fileName}</h4>
          <div className="text-xs text-ink-muted space-y-1">
            <p>Saiz: {formatFileSize(doc.fileSize)}</p>
            <p>Dimuat naik: {formatDate(doc.uploadedAt)}</p>
            {doc.uploader && <p>Oleh: {doc.uploader.name}</p>}
          </div>
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center space-x-2">
        <a
          href={doc.googleDriveLink}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 text-[0.8125rem] font-medium bg-brand text-white rounded-lg hover:bg-brand-hover transition-colors"
        >
          Lihat PDF
        </a>

        {canDelete && (
          <button
            onClick={() => onDelete(doc.id)}
            disabled={deleting === doc.id}
            className="px-3 py-1.5 text-[0.8125rem] font-medium bg-bad-soft text-bad-ink rounded-lg hover:bg-bad hover:text-white transition-colors disabled:opacity-50"
          >
            {deleting === doc.id ? (
              <div className="flex items-center space-x-1">
                <div className="animate-spin rounded-full h-3 w-3 border-b border-white"></div>
                <span>Padam</span>
              </div>
            ) : (
              'Padam'
            )}
          </button>
        )}
      </div>
    </div>
  );
}

interface Document {
  id: string;
  fileName: string;
  fileSize: number;
  googleDriveLink: string;
  uploadedAt: string;
  uploader?: {
    name: string;
  };
}

