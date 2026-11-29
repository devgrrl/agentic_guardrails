import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export interface Burst {
  /** Unique per burst so repeat wins retrigger the effect */
  id: number
  jackpot: boolean
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  rotation: number
  spin: number
  size: number
  color: string
}

interface ParticleBurstProps {
  burst: Burst | null
  /** Confetti colors for regular wins (theme-supplied); jackpots are gold */
  winColors: string[]
  /** Element the confetti erupts from (the reel panel) */
  anchorRef: React.RefObject<HTMLElement | null>
}

const LIFE_MS = 1200
const GRAVITY = 1150 // px/s²
const JACKPOT_COLORS = ['#ffd24a', '#fff0b3', '#ffaa00']

/**
 * Confetti burst on a win: small rotating rects launched from the payline.
 * Rendered as a fixed, portal-mounted viewport overlay so the overshoot can
 * never create scrollbars in the layout.
 */
const ParticleBurst = ({ burst, winColors, anchorRef }: ParticleBurstProps): React.ReactElement => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect((): (() => void) | undefined => {
    if (!burst) return undefined
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const canvas = canvasRef.current
    const anchor = anchorRef.current
    if (!canvas || !anchor) return undefined

    const dpr = Math.min(window.devicePixelRatio, 2)
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext('2d')!
    ctx.scale(dpr, dpr)

    // Spawn along the payline: the vertical center of the reel panel
    const rect = anchor.getBoundingClientRect()
    const spawnY = rect.top + rect.height / 2

    const colors = burst.jackpot ? JACKPOT_COLORS : winColors
    const count = burst.jackpot ? 160 : 90
    const energy = burst.jackpot ? 1.35 : 1
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: rect.left + rect.width * (0.08 + Math.random() * 0.84),
      y: spawnY + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 480 * energy,
      vy: -(260 + Math.random() * 430) * energy,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 14,
      size: 3.5 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)]
    }))

    let raf = 0
    let last = performance.now()
    const t0 = last

    const frame = (now: number): void => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const age = (now - t0) / LIFE_MS

      ctx.clearRect(0, 0, width, height)
      if (age >= 1) return

      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = age < 0.6 ? 1 : 1 - (age - 0.6) / 0.4
      for (const p of particles) {
        p.vy += GRAVITY * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rotation += p.spin * dt
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ctx.clearRect(0, 0, width, height)
    }
  }, [burst, winColors, anchorRef])

  // Portal to <body>: ancestors with backdrop-filter would otherwise trap
  // position:fixed and turn the overshoot into scrollable overflow
  return createPortal(
    <canvas className="confetti-overlay" ref={canvasRef} aria-hidden="true" />,
    document.body
  )
}

export default ParticleBurst
