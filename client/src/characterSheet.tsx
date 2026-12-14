// A page for reviewing every character at once, using the same Avatar the game
// does. Open /characters.html on the dev server. It isn't part of the build.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import './characterSheet.css'
import { Avatar, type PlayerFace } from './Avatar'
import { HAIR_COLORS, SKIN_TONES, TOP_COLORS, type HairStyle } from './playerArt'

const CAST = [
  { name: 'Priya', role: 'Scrum Master', bg: '#F3829A' },
  { name: 'Marcus', role: 'Lead Engineer', bg: '#7CC4A4' },
  { name: 'Theo', role: 'Backend Engineer', bg: '#E8955A' },
  { name: 'Dana', role: 'Product Lead', bg: '#E9B949' },
]

const PLAYER: { label: string; note: string; face: PlayerFace }[] = [
  { label: 'Woman', note: 'Adjustable', face: { style: 'woman', skin: 0 } },
  { label: 'Man', note: 'Adjustable', face: { style: 'man', skin: 2 } },
  { label: 'Non-binary', note: 'Adjustable', face: { style: 'nonbinary', skin: 3 } },
  { label: 'Glasses', note: 'Fixed colours', face: { style: 'glasses', skin: 0 } },
  { label: 'Silhouette', note: 'Default', face: { style: 'silhouette', skin: 0 } },
]

const HAIR_STYLES: HairStyle[] = ['woman', 'man', 'nonbinary']
const PLAYER_BG = '#F6F1E7'

function CharacterSheet() {
  const [talking, setTalking] = useState(false)
  const you = (face: PlayerFace) => <Avatar name="You" bg={PLAYER_BG} face={face} talking={talking} />
  return (
    <main className="sheet">
      <header className="sheet-head">
        <h1>Characters</h1>
        <button className={`face-picker-style ${talking ? 'on' : ''}`} aria-pressed={talking} onClick={() => setTalking((t) => !t)}>
          {talking ? 'Stop talking' : 'Make everyone talk'}
        </button>
      </header>

      <section>
        <h2>The team</h2>
        <div className="sheet-row cast">
          {CAST.map((c) => (
            <figure key={c.name}>
              <Avatar name={c.name} bg={c.bg} talking={talking} />
              <figcaption><strong>{c.name}</strong><span>{c.role}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section>
        <h2>The player</h2>
        <div className="sheet-row player">
          {PLAYER.map((p) => (
            <figure key={p.label}>
              {you(p.face)}
              <figcaption><strong>{p.label}</strong><span>{p.note}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section>
        <h2>Player colours</h2>
        <div className="sheet-swaps">
          <div>
            <h3>Skin</h3>
            {HAIR_STYLES.flatMap((style) =>
              SKIN_TONES.map((t, skin) => <div key={style + t.name} className="sheet-small" title={t.name}>{you({ style, skin })}</div>),
            )}
          </div>
          <div>
            <h3>Hair</h3>
            {HAIR_COLORS.map((h, hair) => (
              <div key={h.name} className="sheet-small" title={h.name}>{you({ style: HAIR_STYLES[hair % 3], skin: hair % 4, hair })}</div>
            ))}
          </div>
          <div>
            <h3>Top</h3>
            {TOP_COLORS.map((t, top) => (
              <div key={t.name} className="sheet-small" title={t.name}>{you({ style: HAIR_STYLES[top % 3], skin: (top + 1) % 4, top })}</div>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<CharacterSheet />)
