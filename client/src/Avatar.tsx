import { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react'
import danaArt from './characters/dana.svg?raw'
import marcusArt from './characters/marcus.svg?raw'
import glassesArt from './characters/player-glasses.svg?raw'
import priyaArt from './characters/priya.svg?raw'
import theoArt from './characters/theo.svg?raw'
import { HAIR_COLORS, SKIN_TONES, TOP_COLORS, playerArt, type HairStyle } from './playerArt'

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

// The cast, drawn in "character design/". The copies in characters/ have the
// background and any drawn clothes removed, the eyes grouped as .face-eyes so they can blink, and the
// resting mouth grouped as .face-mouth-closed so it can be swapped for an open
// one. Coordinates below are in the drawings' own 720 x 720 space.
type Character = {
  art: string
  crop: { x: number; y: number; size: number } // the square the circle shows
  mouth: { x: number; y: number; w: number; lip: string } // the open mouth
  body: Body
  blinkDelay: string
}

// Shoulders are drawn here, not in the art, so they match across the cast and
// hold still while the head nods.
type Body = {
  x: number // centre of the neck
  top: number // where the shoulders start
  neck: number // neck width
  skin: string
  shirt: string
  shade: string
  detail?: React.ReactNode
}

const CHARACTERS: Record<string, Character> = {
  priya: {
    art: priyaArt,
    crop: { x: 16, y: 76, size: 724 },
    mouth: { x: 377, y: 566, w: 24, lip: '#9C7F80' },
    body: {
      x: 384,
      top: 676,
      neck: 96,
      skin: '#C6B0B0',
      shirt: '#F7FF93',
      shade: '#D9DF6A',
      detail: <rect x="-19" y="-19" width="38" height="38" rx="4" transform="translate(384 754) rotate(45)" fill="#31ECEC" />,
    },
    blinkDelay: '0.4s',
  },
  marcus: {
    art: marcusArt,
    crop: { x: 4, y: 88, size: 712 },
    mouth: { x: 362, y: 598, w: 23, lip: '#594747' },
    body: { x: 360, top: 678, neck: 108, skin: '#745C5C', shirt: '#F79AAC', shade: '#DB7488' },
    blinkDelay: '2.1s',
  },
  theo: {
    art: theoArt,
    crop: { x: -12, y: 70, size: 744 },
    mouth: { x: 361, y: 578, w: 24, lip: '#5D5353' },
    body: { x: 360, top: 694, neck: 112, skin: '#FFFFFF', shirt: '#2AD2D2', shade: '#1FB0B3' },
    blinkDelay: '3.3s',
  },
  dana: {
    art: danaArt,
    crop: { x: 4, y: 150, size: 700 },
    mouth: { x: 353, y: 657, w: 25, lip: '#F79AAC' },
    body: {
      x: 352,
      top: 728,
      neck: 90,
      skin: '#FFFFF4',
      shirt: '#4A3579',
      shade: '#35245A',
    },
    blinkDelay: '1.2s',
  },
}

// A drawn character the player can pick. It brings its own background because
// the face is too pale for the player's usual cream circle.
const GLASSES: Character = {
  art: glassesArt,
  crop: { x: 12, y: 102, size: 696 },
  mouth: { x: 362, y: 561, w: 27, lip: '#ADADAD' },
  body: { x: 360, top: 676, neck: 146, skin: '#EDEDE6', shirt: '#37EFEF', shade: '#2AD2D2' },
  blinkDelay: '2.9s',
}
const PLAYER_BG = '#B9A3E3'

function Shoulders({ body }: { body: Body }) {
  const { x, top, neck, skin, shirt, shade, detail } = body
  const w = 214 // half the shoulder width
  const n = neck / 2
  const base = n + 42 // where the neck has curved out to meet the shirt
  const bottom = top + 200
  const neckline = `Q${x} ${top + 84} ${x - base} ${top + 4}`
  return (
    <g>
      <path
        d={`M${x - w} ${bottom} V${top + 122} C${x - w} ${top + 58} ${x - 168} ${top + 24} ${x - base} ${top + 2} H${x + base} C${x + 168} ${top + 24} ${x + w} ${top + 58} ${x + w} ${top + 122} V${bottom} Z`}
        fill={shirt}
      />
      {/* The neck widens into the shoulders and drops inside the neckline. */}
      <path d={`M${x + base} ${top + 4} ${neckline}`} fill="none" stroke={shade} strokeWidth="22" />
      <path
        d={`M${x - n} ${top - 120} H${x + n} V${top - 44} C${x + n} ${top - 12} ${x + n + 14} ${top - 2} ${x + base} ${top + 4} ${neckline} C${x - n - 14} ${top - 2} ${x - n} ${top - 12} ${x - n} ${top - 44} Z`}
        fill={skin}
      />
      {/* Shadow under the chin. */}
      <path d={`M${x - n} ${top - 120} H${x + n} V${top - 44} Q${x} ${top + 14} ${x - n} ${top - 44} Z`} fill="#19102D" fillOpacity="0.14" />
      {detail}
    </g>
  )
}

function CharacterFace({ character, mouth }: { character: Character; mouth: Mouth }) {
  const id = useId().replace(/:/g, '')
  // Gradient ids are made unique so several copies can share a page.
  const html = useMemo(
    () =>
      character.art
        .replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')
        .replace(/paint(\d)_/g, `${id}paint$1_`)
        .replace('class="face-eyes"', `class="face-eyes" style="animation-delay:${character.blinkDelay}"`),
    [character, id],
  )
  const { x, y, w, lip } = character.mouth
  const h = mouth === 2 ? w * 0.78 : w * 0.4
  const { crop } = character
  const place = `scale(${100 / crop.size}) translate(${-crop.x} ${-crop.y})`
  return (
    <>
      <g transform={place}>
        <Shoulders body={character.body} />
      </g>
      <g className={`face-head ${mouth ? 'mouth-open' : ''}`}>
        <g transform={place}>
          <g fill="none" dangerouslySetInnerHTML={{ __html: html }} />
          {mouth > 0 && (
            <>
              <ellipse cx={x} cy={y} rx={w + 5} ry={h + 5} fill={lip} />
              <ellipse cx={x} cy={y} rx={w} ry={h} fill="#19102D" />
              <ellipse cx={x} cy={y + h * 0.55} rx={w * 0.6} ry={h * 0.35} fill="#F79AAC" />
            </>
          )}
        </g>
      </g>
    </>
  )
}

// ---- The player's own face ---------------------------------------------

// Picked in the waiting room: a woman's, man's or non-binary look with its own
// skin tone, hair colour and top, or the drawn character with glasses.
export type PlayerStyle = 'silhouette' | HairStyle | 'glasses'
export type PlayerFace = { skin: number; style: PlayerStyle; hair?: number; top?: number }

// Used until the player picks: a hair colour that suits the skin tone, and a
// different top for each look.
const DEFAULT_HAIR = [1, 1, 0, 0]
const DEFAULT_TOP: Record<HairStyle, number> = { woman: 1, man: 0, nonbinary: 2 }

export const PLAYER_STYLE_LABEL: Record<PlayerStyle, string> = {
  silhouette: 'Silhouette',
  woman: 'Woman',
  man: 'Man',
  nonbinary: 'Non-binary',
  glasses: 'Glasses',
}


// The player's pick, kept in this browser so it's still there next game.
const FACE_KEY = 'thimble-player-face'
const DEFAULT_FACE: PlayerFace = { skin: 1, style: 'silhouette' }
let playerFace: PlayerFace = loadFace()
const faceListeners = new Set<() => void>()

function loadFace(): PlayerFace {
  try {
    const f = JSON.parse(localStorage.getItem(FACE_KEY) ?? 'null')
    const inList = (list: readonly unknown[], i: unknown) => Number.isInteger(i) && (i as number) in list
    if (f && inList(SKIN_TONES, f.skin) && f.style in PLAYER_STYLE_LABEL) {
      return {
        skin: f.skin,
        style: f.style,
        hair: inList(HAIR_COLORS, f.hair) ? f.hair : undefined,
        top: inList(TOP_COLORS, f.top) ? f.top : undefined,
      }
    }
  } catch {
    // no saved face, or storage is blocked
  }
  return DEFAULT_FACE
}

export function setPlayerFace(face: PlayerFace) {
  playerFace = face
  try {
    localStorage.setItem(FACE_KEY, JSON.stringify(face))
  } catch {
    // keep it for this game only
  }
  faceListeners.forEach((l) => l())
}

export function usePlayerFace() {
  return useSyncExternalStore(
    (l) => {
      faceListeners.add(l)
      return () => faceListeners.delete(l)
    },
    () => playerFace,
  )
}

// The player's adjustable character, coloured from their picks.
function playerCharacter(face: PlayerFace & { style: HairStyle }): Character {
  const tone = SKIN_TONES[face.skin]
  const top = TOP_COLORS[face.top ?? DEFAULT_TOP[face.style]]
  return {
    art: playerArt(face.style, tone.skin, tone.shade, HAIR_COLORS[face.hair ?? DEFAULT_HAIR[face.skin]].color),
    crop: { x: 2, y: 70, size: 716 },
    mouth: { x: 360, y: 569, w: 24, lip: tone.shade },
    body: { x: 360, top: 674, neck: face.style === 'man' ? 112 : 96, skin: tone.skin, shirt: top.color, shade: top.shade },
    blinkDelay: '1.7s',
  }
}

export function Avatar({
  name,
  bg,
  talking = false,
  className = '',
  mouth: fixedMouth,
  face,
}: {
  name: string
  bg: string
  talking?: boolean
  className?: string
  mouth?: Mouth // pins the mouth shape, for previews
  face?: PlayerFace // overrides the player's saved face, for previews
}) {
  const savedFace = usePlayerFace()
  const playerFace = name === 'You' ? (face ?? savedFace) : null
  const character = useMemo(() => {
    if (!playerFace) return CHARACTERS[name.split(' ')[0].toLowerCase()]
    if (playerFace.style === 'silhouette') return undefined
    if (playerFace.style === 'glasses') return GLASSES
    return playerCharacter({ ...playerFace, style: playerFace.style })
  }, [name, playerFace])
  const liveMouth = useMouth(talking && !!character && fixedMouth === undefined)
  const mouth = fixedMouth ?? liveMouth
  const clip = `face-clip${useId().replace(/:/g, '')}`
  if (!playerFace && !character) return <>{name[0]}</>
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
        <rect width="100" height="100" fill={playerFace && character ? PLAYER_BG : bg} />
        {character ? (
          <CharacterFace character={character} mouth={mouth} />
        ) : (
          <g className="face-head" fill="#8FA89E">
            <path d="M14 104 C14 82 31 73 50 73 C69 73 86 82 86 104 Z" />
            <ellipse cx="50" cy="44" rx="18" ry="21" />
          </g>
        )}
      </g>
    </svg>
  )
}

function Swatches({
  label,
  options,
  value,
  onPick,
}: {
  label: string
  options: readonly { name: string; color: string }[]
  value: number
  onPick: (i: number) => void
}) {
  return (
    <div className="face-picker-swatches" role="radiogroup" aria-label={label}>
      <span className="face-picker-label" aria-hidden="true">{label}</span>
      {options.map((o, i) => (
        <button
          key={o.name}
          role="radio"
          aria-checked={value === i}
          aria-label={o.name}
          title={o.name}
          className={`face-picker-skin ${value === i ? 'on' : ''}`}
          style={{ background: o.color }}
          onClick={() => onPick(i)}
        />
      ))}
    </div>
  )
}

const SKIN_SWATCHES = SKIN_TONES.map((t) => ({ name: t.name, color: t.skin }))

// Pick your face. Colours show only for the looks that use them.
export function PlayerFacePicker() {
  const face = usePlayerFace()
  const styles = Object.keys(PLAYER_STYLE_LABEL) as PlayerStyle[]
  const { style } = face
  return (
    <div className="face-picker">
      <div className="face-picker-row" role="radiogroup" aria-label="Your look">
        {styles.map((st) => (
          <button
            key={st}
            role="radio"
            aria-checked={style === st}
            className={`face-picker-style ${style === st ? 'on' : ''}`}
            onClick={() => setPlayerFace({ ...face, style: st })}
          >
            {PLAYER_STYLE_LABEL[st]}
          </button>
        ))}
      </div>
      {style !== 'silhouette' && style !== 'glasses' && (
        <div className="face-picker-colors">
          <Swatches label="Skin" options={SKIN_SWATCHES} value={face.skin} onPick={(skin) => setPlayerFace({ ...face, skin })} />
          <Swatches label="Hair" options={HAIR_COLORS} value={face.hair ?? DEFAULT_HAIR[face.skin]} onPick={(hair) => setPlayerFace({ ...face, hair })} />
          <Swatches label="Top" options={TOP_COLORS} value={face.top ?? DEFAULT_TOP[style]} onPick={(top) => setPlayerFace({ ...face, top })} />
        </div>
      )}
    </div>
  )
}
