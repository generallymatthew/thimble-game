import { useEffect, useRef } from 'react'

// Thimble's live avatar: a soft dome with a pill mouth, following the brand
// guide's five states. Ported from the motion code in
// mockups/thimble-states-demo.html (itself taken from Mend's live session
// page). Every state keeps all four bloom colors; the state only changes
// which one leads.

export type ThimbleState = 'idle' | 'listening' | 'thinking' | 'talking' | 'paused'

type Shape = {
  radius: string
  mouthTop: number
  mouthW: number
  mouthH: number
  mouthX?: number
  mouthRound?: string
}

const DOME_RADIUS = '50% 50% 50% 50% / 58% 58% 42% 42%'
const SHAPES: Record<ThimbleState, Shape> = {
  idle: { radius: '50% 50% 48% 52% / 58% 58% 42% 42%', mouthTop: 60, mouthW: 0.11, mouthH: 0.028 },
  listening: { radius: '50% 50% 48% 52% / 58% 58% 42% 42%', mouthTop: 60, mouthW: 0.11, mouthH: 0.028 },
  thinking: { radius: DOME_RADIUS, mouthTop: 62, mouthW: 0.12, mouthH: 0.07, mouthX: 58, mouthRound: '50%' },
  talking: { radius: DOME_RADIUS, mouthTop: 63, mouthW: 0.19, mouthH: 0.12, mouthRound: '50%' },
  paused: { radius: DOME_RADIUS, mouthTop: 60, mouthW: 0.14, mouthH: 0.03 },
}

type Bloom = 'idle' | 'listening' | 'thinking' | 'talking'
const BLOOM_ORDER: Bloom[] = ['idle', 'listening', 'thinking', 'talking']
const BLOOM_RGB: Record<Bloom, [number, number, number]> = {
  idle: [163, 207, 224],
  listening: [176, 222, 209],
  thinking: [233, 185, 73],
  talking: [243, 130, 154],
}
// Each color sits in its own corner.
const BLOOM_POS: Record<Bloom, [number, number]> = {
  idle: [15, 15],
  listening: [85, 15],
  thinking: [80, 85],
  talking: [20, 85],
}
const BLOOM_WEIGHTS: Record<ThimbleState, Record<Bloom, number>> = {
  idle: { idle: 0.46, listening: 0.2, thinking: 0.14, talking: 0.2 },
  listening: { idle: 0.2, listening: 0.46, thinking: 0.2, talking: 0.14 },
  thinking: { idle: 0.14, listening: 0.2, thinking: 0.46, talking: 0.2 },
  talking: { idle: 0.2, listening: 0.14, thinking: 0.2, talking: 0.46 },
  paused: { idle: 0.25, listening: 0.25, thinking: 0.25, talking: 0.25 },
}

function paintBloom(body: HTMLElement, state: ThimbleState, size: number) {
  const w = BLOOM_WEIGHTS[state]
  let r = 0
  let g = 0
  let b = 0
  for (const k of BLOOM_ORDER) {
    r += BLOOM_RGB[k][0] * w[k]
    g += BLOOM_RGB[k][1] * w[k]
    b += BLOOM_RGB[k][2] * w[k]
  }
  body.style.backgroundColor = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
  const blobs = BLOOM_ORDER.map((k) => {
    const [cr, cg, cb] = BLOOM_RGB[k]
    const [x, y] = BLOOM_POS[k]
    const radius = (16 + w[k] * 110).toFixed(1)
    const alpha = Math.min(1, 0.3 + w[k] * 1.1).toFixed(2)
    return `radial-gradient(circle at ${x}% ${y}%, rgba(${cr},${cg},${cb},${alpha}) 0%, transparent ${radius}%)`
  }).join(',')
  const [hx, hy] = BLOOM_POS[state === 'paused' ? 'idle' : state]
  body.style.backgroundImage = `radial-gradient(circle at ${hx}% ${hy}%, rgba(255,255,255,.7) 0%, transparent 16%),${blobs}`
  // Highlight at the leading corner, soft inset shade on the opposite side.
  // Offsets scale with size so small domes don't go muddy.
  const k = size / 110
  const sx = (hx < 50 ? -15 : 15) * k
  const sy = (hy < 50 ? -17 : 17) * k
  const blur = 20 * k
  body.style.boxShadow = `inset ${sx.toFixed(1)}px ${sy.toFixed(1)}px ${blur.toFixed(1)}px ${(-10 * k).toFixed(1)}px rgba(0,0,0,.22), inset ${(-0.7 * sx).toFixed(1)}px ${(-0.7 * sy).toFixed(1)}px ${(18 * k).toFixed(1)}px ${(-10 * k).toFixed(1)}px rgba(255,255,255,.35)`
}

function wobbleRadius(domeFactor: number, lvl: number) {
  const capY = 50 + (12 + 3 * lvl) * domeFactor
  const rimY = 50 - (14 + 3 * lvl) * domeFactor
  return `50% 50% 50% 50% / ${capY.toFixed(1)}% ${capY.toFixed(1)}% ${rimY.toFixed(1)}% ${rimY.toFixed(1)}%`
}

const DOTS = [
  { r: 7, speed: 4.6, phase: 0 },
  { r: 5, speed: -3.6, phase: 2.1 },
  { r: 8, speed: 3.1, phase: 4.2 },
]

export function ThimbleDome({ state, size, className = '' }: { state: ThimbleState; size: number; className?: string }) {
  const ringRef = useRef<HTMLSpanElement>(null)
  const bodyRef = useRef<HTMLSpanElement>(null)
  const mouthRef = useRef<HTMLSpanElement>(null)
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([])

  useEffect(() => {
    const ring = ringRef.current
    const body = bodyRef.current
    const mouth = mouthRef.current
    if (!ring || !body || !mouth) return
    const shape = SHAPES[state]
    body.style.borderRadius = shape.radius
    paintBloom(body, state, size)
    mouth.style.top = `${shape.mouthTop}%`
    mouth.style.left = `${shape.mouthX ?? 50}%`
    mouth.style.width = `${shape.mouthW * size}px`
    mouth.style.height = `${shape.mouthH * size}px`
    mouth.style.borderRadius = shape.mouthRound ?? '999px'
    ring.style.transform = 'none'
    const dotSize = size * 0.065
    dotRefs.current.forEach((d) => {
      if (d) d.style.width = d.style.height = `${dotSize}px`
    })

    const active = state === 'listening' || state === 'thinking' || state === 'talking'
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!active || still) return

    let raf = 0
    let lastT: number | null = null
    let lvl = 0
    let mouthLevel = 0
    let breathePhase = 0
    let wobblePhase = 0
    const tick = (now: number) => {
      const dt = Math.min(0.1, lastT == null ? 0 : (now - lastT) / 1000)
      lastT = now
      const t = now / 1000
      const listening = state === 'listening'
      const thinking = state === 'thinking'
      const talking = state === 'talking'

      const y = listening ? 4 * Math.pow(Math.max(0, Math.sin((2 * Math.PI * t) / 2.6)), 1.5) : 0
      const tilt = thinking ? -10 + 2 * Math.sin(t * 1.2) : 0
      const breathePeriod = listening ? 3 : talking ? 2.2 : 3
      breathePhase = (breathePhase + dt / breathePeriod) % 1
      const breathe = 1 + 0.035 * (1 - Math.cos(2 * Math.PI * breathePhase))
      ring.style.transform = `translateY(${y.toFixed(2)}%) rotate(${tilt.toFixed(2)}deg) scale(${breathe.toFixed(4)})`

      // Thimble has no voice or mic in the game, so its level is made up.
      const input = talking
        ? Math.max(0, Math.sin(t * 3)) * Math.max(0, Math.sin(t * 1.1 + 1))
        : listening
          ? 0.5 + 0.5 * Math.sin(t * 0.7)
          : 0.15
      const rate = talking ? 0.45 : listening ? (input > lvl ? 0.6 : 0.12) : 0.3
      lvl += (input - lvl) * rate

      wobblePhase = (wobblePhase + dt / (thinking ? 3.4 : 1.6)) % 1
      body.style.borderRadius = wobbleRadius((1 + Math.cos(wobblePhase * 2 * Math.PI)) / 2, lvl)

      if (thinking) {
        const cx = size * (59 / 118)
        const cy = size * (36 / 118)
        const half = dotSize / 2
        DOTS.forEach((d, i) => {
          const el = dotRefs.current[i]
          if (!el) return
          const ang = t * d.speed + d.phase
          const r = size * (d.r / 118)
          el.style.transform = `translate(${(cx + Math.cos(ang) * r - half).toFixed(1)}px, ${(cy + Math.sin(ang) * r * 0.8 - half).toFixed(1)}px)`
        })
      }

      if (talking) {
        mouthLevel += (input - mouthLevel) * (input > mouthLevel ? 0.7 : 0.25)
        const minH = size * 0.03
        const maxH = shape.mouthW * size * 0.7
        mouth.style.height = `${minH + (maxH - minH) * mouthLevel}px`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [state, size])

  return (
    <span
      className={`tdome tdome-${state} ${className}`}
      style={{ width: size, height: size * 1.14 }}
      aria-hidden="true"
    >
      <span className="tdome-shadow" />
      <span className="tdome-bob">
        <span className="tdome-ring" ref={ringRef} style={{ width: size, height: size }}>
          <span className="tdome-body" ref={bodyRef}>
            <span className="tdome-mouth" ref={mouthRef} />
          </span>
          {state === 'thinking' &&
            DOTS.map((_, i) => (
              <span
                key={i}
                className="tdome-dot"
                ref={(el) => {
                  dotRefs.current[i] = el
                }}
              />
            ))}
        </span>
      </span>
    </span>
  )
}
