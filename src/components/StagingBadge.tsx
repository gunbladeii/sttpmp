// Visible only on the staging build (NEXT_PUBLIC_STAGING=1). Renders nothing in production.
export default function StagingBadge() {
  if (process.env.NEXT_PUBLIC_STAGING !== '1') return null

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        left: 12,
        bottom: 12,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 12px',
        borderRadius: 999,
        background: '#F5C518',
        color: '#16151D',
        font: '600 12px Inter, system-ui, sans-serif',
        boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
      }}
    >
      <span>STAGING · bukan sistem live</span>
      <a href="/staging-off" style={{ color: '#16151D', textDecoration: 'underline' }}>
        Balik ke live
      </a>
    </div>
  )
}
