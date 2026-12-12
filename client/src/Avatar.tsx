import { useEffect, useId, useState } from 'react'

// Cartoon faces for the people in the call. The mouth moves while someone is
// talking: in time with the voice's loudness when voices are on, and with a
// made-up talking rhythm while only captions show.

type Mouth = 0 | 1 | 2 // closed, half open, open

// ---- Mouth driver -------------------------------------------------------

let ctx: AudioContext | null = null
let analyser: AnalyserNode | null = null
let samples: Uint8Array<ArrayBuffer> | null = null
// 'audio': follow the voice. 'fake': no voice is playing, so flap to a rhythm.
let mode: 'audio' | 'fake' = 'fake'

// Called from the click that turns voices on, so the browser lets the audio
// context run.
export function primeVoiceAudio() {
  try {
    if (!ctx) {
      ctx = new AudioContext()
      analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      analyser.connect(ctx.destination)
      samples = new Uint8Array(analyser.fftSize)
    }
    void ctx.resume()
  } catch {
    ctx = null
  }
}

// Route a voice line through the analyser so faces can follow it. If the
// audio context isn't running the line plays as normal and faces fake it.
export function followVoice(audio: HTMLAudioElement) {
  if (ctx && analyser && ctx.state === 'running') {
    try {
      ctx.createMediaElementSource(audio).connect(analyser)
      mode = 'audio'
      return
    } catch {
      // fall through to the fake rhythm
    }
  }
  mode = 'fake'
}

export function voiceNotPlaying() {
  mode = 'fake'
}

function audioMouth(): Mouth {
  if (!analyser || !samples) return 0
  analyser.getByteTimeDomainData(samples)
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const v = (samples[i] - 128) / 128
    sum += v * v
  }
  const rms = Math.sqrt(sum / samples.length)
  return rms < 0.03 ? 0 : rms < 0.09 ? 1 : 2
}

function useMouth(active: boolean): Mouth {
  const [mouth, setMouth] = useState<Mouth>(0)
  useEffect(() => {
    if (!active) {
      setMouth(0)
      return
    }
    let raf = 0
    let nextFake = 0
    let fake: Mouth = 1
    const tick = (t: number) => {
      if (mode === 'audio') {
        setMouth(audioMouth())
      } else {
        if (t >= nextFake) {
          const r = Math.random()
          fake = r < 0.22 ? 0 : r < 0.6 ? 1 : 2
          nextFake = t + 90 + Math.random() * 70
        }
        setMouth(fake)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active])
  return mouth
}

// ---- Faces --------------------------------------------------------------

type Look = {
  skin: string
  shade: string
  hair: string
  top: string
  back?: React.ReactNode // hair behind the head
  front: React.ReactNode // hair, beard and glasses over the face
  extra?: React.ReactNode // drawn on the face before the features
  blinkDelay: string
}

const INK = '#1F1A17'

const LOOKS: Record<string, Look> = {
  priya: {
    skin: '#B9785A',
    shade: '#97583F',
    hair: '#2A1A16',
    top: '#2E6B5B',
    blinkDelay: '0.4s',
    back: <path d="M28 46 Q27 19 50 19 Q73 19 72 46 L75 82 Q50 90 25 82 Z" fill="#2A1A16" />,
    front: (
      <>
        <path d="M30 47 Q29 23 50 22 Q71 23 70 47 Q68 33 53 29 L50 34 L47 29 Q32 33 30 47 Z" fill="#2A1A16" />
        <circle cx="30.5" cy="56" r="1.8" fill="#E9B949" />
        <circle cx="69.5" cy="56" r="1.8" fill="#E9B949" />
      </>
    ),
  },
  marcus: {
    skin: '#6E4532',
    shade: '#55331F',
    hair: '#1B1310',
    top: '#26324A',
    blinkDelay: '2.1s',
    front: (
      <>
        <path d="M31 42 Q31 22 50 22 Q69 22 69 42 Q67 30 50 30 Q33 30 31 42 Z" fill="#1B1310" />
        <path
          d="M31 49 Q31 71 50 71 Q69 71 69 49 Q67 61 60 62 Q55 57 50 57.5 Q45 57 40 62 Q33 61 31 49 Z"
          fill="#1B1310"
        />
        <g fill="none" stroke={INK} strokeWidth="1.6">
          <rect x="36" y="42" width="11" height="9" rx="3.5" />
          <rect x="53" y="42" width="11" height="9" rx="3.5" />
          <path d="M47 46 Q50 44.5 53 46" />
        </g>
      </>
    ),
  },
  theo: {
    skin: '#F1C6A6',
    shade: '#DCA584',
    hair: '#9A4724',
    top: '#2D4F7C',
    blinkDelay: '3.3s',
    front: (
      <g fill="#9A4724">
        <circle cx="35" cy="34" r="7" />
        <circle cx="43" cy="27" r="7.5" />
        <circle cx="52" cy="25" r="7.5" />
        <circle cx="61" cy="28" r="7" />
        <circle cx="67" cy="35" r="6" />
        <circle cx="31" cy="41" r="4.5" />
        <circle cx="69" cy="42" r="4" />
      </g>
    ),
    extra: (
      <g fill="#C9825E" opacity="0.7">
        <circle cx="39" cy="53" r="0.9" />
        <circle cx="42" cy="54.5" r="0.9" />
        <circle cx="38" cy="56" r="0.9" />
        <circle cx="61" cy="53" r="0.9" />
        <circle cx="58" cy="54.5" r="0.9" />
        <circle cx="62" cy="56" r="0.9" />
      </g>
    ),
  },
  dana: {
    skin: '#E9B694',
    shade: '#D19774',
    hair: '#6B2E24',
    top: '#1E463A',
    blinkDelay: '1.2s',
    back: <path d="M27 46 Q27 19 50 19 Q73 19 73 46 L73 66 Q50 70 27 66 Z" fill="#6B2E24" />,
    front: <path d="M29 48 Q28 21 52 21 Q72 22 71 44 Q62 29 42 33 Q33 37 29 48 Z" fill="#6B2E24" />,
  },
}

function MouthShape({ mouth }: { mouth: Mouth }) {
  if (mouth === 0) {
    return <path d="M44.5 60 Q50 63 55.5 60" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
  }
  if (mouth === 1) {
    return (
      <g>
        <ellipse cx="50" cy="61" rx="4.6" ry="2.4" fill="#5B1F22" />
        <path d="M46 61.6 Q50 63.4 54 61.6" fill="#E07A84" />
      </g>
    )
  }
  return (
    <g>
      <ellipse cx="50" cy="61.5" rx="5.2" ry="4.4" fill="#5B1F22" />
      <rect x="46.6" y="57.4" width="6.8" height="1.8" rx="0.9" fill="#FFFFFF" />
      <ellipse cx="50" cy="64.2" rx="3.4" ry="1.6" fill="#E07A84" />
    </g>
  )
}

export function hasFace(name: string) {
  return name.split(' ')[0].toLowerCase() in LOOKS
}

export function Avatar({
  name,
  bg,
  talking = false,
  className = '',
  mouth: fixedMouth,
}: {
  name: string
  bg: string
  talking?: boolean
  className?: string
  mouth?: Mouth // pins the mouth shape, for previews
}) {
  const look = LOOKS[name.split(' ')[0].toLowerCase()]
  const liveMouth = useMouth(talking && !!look && fixedMouth === undefined)
  const mouth = fixedMouth ?? liveMouth
  const clip = `face-clip${useId().replace(/:/g, '')}`
  if (!look) return <>{name[0]}</>
  return (
    <svg
      className={`face ${talking ? 'talking' : ''} ${className}`}
      viewBox="0 0 100 100"
      role="img"
      aria-label={name}
    >
      <defs>
        <clipPath id={clip}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" fill={bg} />
        <path d="M12 104 C12 82 30 74 50 74 C70 74 88 82 88 104 Z" fill={look.top} />
        <g className="face-head">
          {look.back}
          <rect x="44" y="62" width="12" height="14" rx="5" fill={look.shade} />
          <circle cx="31" cy="49" r="4.2" fill={look.shade} />
          <circle cx="69" cy="49" r="4.2" fill={look.shade} />
          <ellipse cx="50" cy="47" rx="19" ry="22" fill={look.skin} />
          {look.extra}
          <g className="face-eyes" style={{ animationDelay: look.blinkDelay }}>
            <circle cx="41.5" cy="47" r="2.4" fill={INK} />
            <circle cx="58.5" cy="47" r="2.4" fill={INK} />
          </g>
          <g fill="none" stroke={look.hair} strokeWidth="1.9" strokeLinecap="round">
            <path d="M37.5 41.5 Q41.5 39 45.5 41" />
            <path d="M54.5 41 Q58.5 39 62.5 41.5" />
          </g>
          <path d="M50 49 Q47.6 54.5 50.6 55" fill="none" stroke={look.shade} strokeWidth="1.6" strokeLinecap="round" />
          {look.front}
          <MouthShape mouth={mouth} />
        </g>
      </g>
    </svg>
  )
}
