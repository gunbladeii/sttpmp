'use client'

import { useEffect, useRef } from 'react'

/**
 * Interactive dark backdrop: drifting aurora orbs, a masked grid that lights up
 * under the pointer, and a canvas constellation that reaches for the cursor.
 * Click/tap sends out a pulse ring. Pauses when off-screen or the tab is hidden,
 * draws one static frame under prefers-reduced-motion.
 *
 * `fixed` covers the viewport (landing); otherwise it fills its positioned parent.
 */
export default function HeroBackground({ fixed = false, density = 1 }: { fixed?: boolean; density?: number }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const root = rootRef.current
    const canvas = canvasRef.current
    if (!root || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let dpr = 1
    let raf = 0
    let running = false
    let visible = true

    type Node = { x: number; y: number; vx: number; vy: number; r: number; hue: number }
    type Pulse = { x: number; y: number; t: number }
    let nodes: Node[] = []
    const pulses: Pulse[] = []
    const mouse = { x: -9999, y: -9999, active: false }

    const resize = () => {
      const rect = root.getBoundingClientRect()
      w = rect.width
      h = rect.height
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.min(90, Math.max(24, Math.round(((w * h) / 16000) * density)))
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: Math.random() * 1.4 + 0.6,
        // mostly indigo/violet, a few amber sparks like the logo bolt
        hue: Math.random() < 0.12 ? 45 : 245 + Math.random() * 30,
      }))
      if (!running) draw()
    }

    const LINK = 130
    const REACH = 180

    const draw = () => {
      ctx.clearRect(0, 0, w, h)

      for (const n of nodes) {
        if (!reduced) {
          // gentle repulsion from the cursor
          if (mouse.active) {
            const dx = n.x - mouse.x
            const dy = n.y - mouse.y
            const d2 = dx * dx + dy * dy
            if (d2 < REACH * REACH && d2 > 1) {
              const f = (1 - Math.sqrt(d2) / REACH) * 0.06
              n.vx += (dx / Math.sqrt(d2)) * f
              n.vy += (dy / Math.sqrt(d2)) * f
            }
          }
          n.vx *= 0.985
          n.vy *= 0.985
          // keep a minimum drift so the field never freezes
          if (Math.abs(n.vx) < 0.05) n.vx += (Math.random() - 0.5) * 0.02
          if (Math.abs(n.vy) < 0.05) n.vy += (Math.random() - 0.5) * 0.02
          n.x += n.vx
          n.y += n.vy
          if (n.x < -20) n.x = w + 20
          if (n.x > w + 20) n.x = -20
          if (n.y < -20) n.y = h + 20
          if (n.y > h + 20) n.y = -20
        }
      }

      // links between neighbours
      ctx.lineWidth = 1
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const d2 = dx * dx + dy * dy
          if (d2 < LINK * LINK) {
            const o = (1 - Math.sqrt(d2) / LINK) * 0.22
            ctx.strokeStyle = `rgba(143,130,255,${o})`
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }

      // links to the cursor
      if (mouse.active) {
        for (const n of nodes) {
          const dx = n.x - mouse.x
          const dy = n.y - mouse.y
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d < REACH * 1.2) {
            ctx.strokeStyle = `rgba(179,168,255,${(1 - d / (REACH * 1.2)) * 0.45})`
            ctx.beginPath()
            ctx.moveTo(n.x, n.y)
            ctx.lineTo(mouse.x, mouse.y)
            ctx.stroke()
          }
        }
      }

      // nodes
      for (const n of nodes) {
        let boost = 0
        if (mouse.active) {
          const d = Math.hypot(n.x - mouse.x, n.y - mouse.y)
          boost = Math.max(0, 1 - d / REACH)
        }
        ctx.fillStyle = n.hue === 45 ? `rgba(245,197,24,${0.55 + boost * 0.45})` : `hsla(${n.hue},90%,78%,${0.45 + boost * 0.55})`
        ctx.beginPath()
        ctx.arc(n.x, n.y, n.r + boost * 1.6, 0, Math.PI * 2)
        ctx.fill()
      }

      // click pulses
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i]
        p.t += 1
        const life = p.t / 70
        if (life >= 1) {
          pulses.splice(i, 1)
          continue
        }
        const radius = 10 + life * 220
        ctx.strokeStyle = `rgba(143,130,255,${(1 - life) * 0.6})`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
        ctx.stroke()
        // push nearby nodes outward as the ring passes
        for (const n of nodes) {
          const dx = n.x - p.x
          const dy = n.y - p.y
          const d = Math.hypot(dx, dy)
          if (Math.abs(d - radius) < 14 && d > 1) {
            n.vx += (dx / d) * 0.12 * (1 - life)
            n.vy += (dy / d) * 0.12 * (1 - life)
          }
        }
        ctx.lineWidth = 1
      }

      if (running) raf = requestAnimationFrame(draw)
    }

    const start = () => {
      if (reduced || running || !visible || document.hidden) return
      running = true
      raf = requestAnimationFrame(draw)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }

    const onMove = (e: PointerEvent) => {
      const rect = root.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
      mouse.x = x
      mouse.y = y
      mouse.active = inside && e.pointerType !== 'touch'
      root.style.setProperty('--mx', `${x}px`)
      root.style.setProperty('--my', `${y}px`)
      root.style.setProperty('--spot', inside ? '1' : '0')
    }
    const onLeave = () => {
      mouse.active = false
      root.style.setProperty('--spot', '0')
    }
    const onDown = (e: PointerEvent) => {
      if (reduced) return
      const target = e.target as HTMLElement | null
      // don't fire on buttons, links or form fields
      if (target?.closest('a,button,input,select,textarea,label,[role="dialog"]')) return
      const rect = root.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
      pulses.push({ x, y, t: 0 })
      if (pulses.length > 4) pulses.shift()
    }
    const onVis = () => (document.hidden ? stop() : start())

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) start()
      else stop()
    })
    io.observe(root)
    const ro = new ResizeObserver(resize)
    ro.observe(root)

    resize()
    start()
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    document.addEventListener('visibilitychange', onVis)

    return () => {
      stop()
      io.disconnect()
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [density])

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`hero-bg pointer-events-none ${fixed ? 'fixed' : 'absolute'} inset-0 z-0 overflow-hidden`}
    >
      <div className="hero-orb hero-orb-1" />
      <div className="hero-orb hero-orb-2" />
      <div className="hero-orb hero-orb-3" />
      <div className="hero-grid" />
      <div className="hero-grid hero-grid-spot" />
      <div className="hero-spot" />
      <canvas ref={canvasRef} className="absolute inset-0" />
      <div className="hero-vignette" />
    </div>
  )
}
