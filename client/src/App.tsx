import { useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE = 'http://localhost:8787'

type NpcId = 'marcus' | 'priya' | 'devon'

interface ChatMessage {
  role: 'user' | 'npc'
  text: string
}

interface NpcThread {
  displayName: string
  trustScore: number
  messages: ChatMessage[]
  lastMove: string | null
}

interface ThimbleTurn {
  should_intervene_proactively: boolean
  dome_mood: 'calm' | 'attentive' | 'alert_tension'
  nudge_message: string
  detected_blind_spot: string
}

interface NpcTurn {
  reply_text: string
  typing_delay_ms: number
  attribution_error_detected: boolean
  empathy_move_type: string
  trust_delta: number
  new_trust_score: number
  unlocked_constraint_id: string
  thimble: ThimbleTurn | null
}

interface ThimbleMessage {
  role: 'thimble' | 'you'
  text: string
}

interface ZoomLine {
  speaker: string
  text: string
}

interface ZoomState {
  started: boolean
  tension: number
  resolved: boolean
  transcript: ZoomLine[]
}

interface ZoomInterveneResult {
  verdict: {
    names_structural_cause: boolean
    blames_individual: boolean
    violates_recorded_call_secrecy: boolean
    leaked_unearned_info: boolean
    room_tension_delta: number
    resolved: boolean
  }
  zoom: ZoomState
}

const NPC_ORDER: NpcId[] = ['marcus', 'priya', 'devon']
type View = 'dm' | 'zoom'

function App() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [threads, setThreads] = useState<Record<NpcId, NpcThread> | null>(null)
  const [activeNpc, setActiveNpc] = useState<NpcId>('marcus')
  const [draft, setDraft] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const [isThimbleOpen, setIsThimbleOpen] = useState(false)
  const [domeMood, setDomeMood] = useState<'calm' | 'attentive' | 'alert_tension'>('calm')
  const [hasUnread, setHasUnread] = useState(false)
  const [thimbleMessages, setThimbleMessages] = useState<ThimbleMessage[]>([])
  const [thimbleDraft, setThimbleDraft] = useState('')
  const [thimbleTyping, setThimbleTyping] = useState(false)
  const thimbleScrollRef = useRef<HTMLDivElement>(null)

  const [view, setView] = useState<View>('dm')
  const [zoom, setZoom] = useState<ZoomState>({ started: false, tension: 60, resolved: false, transcript: [] })
  const [zoomDraft, setZoomDraft] = useState('')
  const [zoomSending, setZoomSending] = useState(false)
  const [lastVerdict, setLastVerdict] = useState<ZoomInterveneResult['verdict'] | null>(null)
  const zoomScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/session`, { method: 'POST' })
      .then((r) => r.json())
      .then((data) => {
        setSessionId(data.sessionId)
        const initial: Record<string, NpcThread> = {}
        for (const id of NPC_ORDER) {
          const npc = data.npcs[id]
          initial[id] = {
            displayName: npc.displayName,
            trustScore: npc.trustScore,
            messages: [{ role: 'npc', text: npc.openingLine }],
            lastMove: null,
          }
        }
        setThreads(initial as Record<NpcId, NpcThread>)
      })
      .catch(() => {
        setThreads(
          Object.fromEntries(
            NPC_ORDER.map((id) => [
              id,
              {
                displayName: id,
                trustScore: 0,
                messages: [{ role: 'npc', text: '[connection error — is the server running on :8787?]' }],
                lastMove: null,
              },
            ])
          ) as Record<NpcId, NpcThread>
        )
      })
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [threads, activeNpc, isTyping])

  useEffect(() => {
    thimbleScrollRef.current?.scrollTo({ top: thimbleScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [thimbleMessages, thimbleTyping, isThimbleOpen])

  useEffect(() => {
    zoomScrollRef.current?.scrollTo({ top: zoomScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [zoom, view])

  async function enterZoom() {
    setView('zoom')
    if (!sessionId || zoom.started) return
    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/start`, { method: 'POST' })
      const data: ZoomState = await res.json()
      setZoom(data)
    } catch {
      // leave zoom state as-is; the composer will surface errors on first send
    }
  }

  async function sendZoomIntervene() {
    const text = zoomDraft.trim()
    if (!text || !sessionId || zoomSending || zoom.resolved) return

    setZoomDraft('')
    setZoomSending(true)
    setZoom((z) => ({ ...z, transcript: [...z.transcript, { speaker: 'You', text }] }))

    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/intervene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: ZoomInterveneResult = await res.json()
      setZoom(data.zoom)
      setLastVerdict(data.verdict)
    } catch (err) {
      setZoom((z) => ({ ...z, transcript: [...z.transcript, { speaker: 'System', text: `[error: ${String(err)}]` }] }))
    } finally {
      setZoomSending(false)
    }
  }

  function handleZoomKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') sendZoomIntervene()
  }

  async function sendMessage() {
    const text = draft.trim()
    if (!text || !sessionId || isTyping || !threads) return

    const npc = activeNpc
    setThreads((t) => (t ? { ...t, [npc]: { ...t[npc], messages: [...t[npc].messages, { role: 'user', text }] } } : t))
    setDraft('')
    setIsTyping(true)

    try {
      const res = await fetch(`${API_BASE}/api/npc/${npc}/${sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const turn: NpcTurn = await res.json()

      await new Promise((resolve) => setTimeout(resolve, Math.min(turn.typing_delay_ms, 3000)))

      setThreads((t) =>
        t
          ? {
              ...t,
              [npc]: {
                ...t[npc],
                messages: [...t[npc].messages, { role: 'npc', text: turn.reply_text }],
                trustScore: turn.new_trust_score,
                lastMove: turn.empathy_move_type,
              },
            }
          : t
      )

      if (turn.thimble) {
        setDomeMood(turn.thimble.dome_mood)
        if (turn.thimble.should_intervene_proactively) {
          setThimbleMessages((m) => [...m, { role: 'thimble', text: turn.thimble!.nudge_message }])
          setIsThimbleOpen(true)
          setHasUnread(false)
        } else {
          setHasUnread(true)
        }
      }
    } catch (err) {
      setThreads((t) =>
        t
          ? { ...t, [npc]: { ...t[npc], messages: [...t[npc].messages, { role: 'npc', text: `[error: ${String(err)}]` }] } }
          : t
      )
    } finally {
      setIsTyping(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') sendMessage()
  }

  async function sendThimbleMessage() {
    const text = thimbleDraft.trim()
    if (!text || !sessionId || thimbleTyping) return

    setThimbleMessages((m) => [...m, { role: 'you', text }])
    setThimbleDraft('')
    setThimbleTyping(true)

    try {
      const res = await fetch(`${API_BASE}/api/thimble/${sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const turn: ThimbleTurn = await res.json()
      setDomeMood(turn.dome_mood)
      setThimbleMessages((m) => [...m, { role: 'thimble', text: turn.nudge_message }])
    } catch (err) {
      setThimbleMessages((m) => [...m, { role: 'thimble', text: `[error: ${String(err)}]` }])
    } finally {
      setThimbleTyping(false)
    }
  }

  function handleThimbleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') sendThimbleMessage()
  }

  if (!threads) {
    return <div className="workspace loading">Connecting...</div>
  }

  const thread = threads[activeNpc]
  const trustLabel =
    thread.trustScore >= 65 ? 'open' : thread.trustScore >= 40 ? 'warming up' : thread.trustScore >= 20 ? 'guarded' : 'shut down'

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="workspace-name">Q4 Roadmap — incident</div>
        <div className="channel-list">
          <div className="channel-label">Direct Messages</div>
          {NPC_ORDER.map((id) => (
            <div
              key={id}
              className={`channel ${view === 'dm' && id === activeNpc ? 'active' : ''}`}
              onClick={() => {
                setView('dm')
                setActiveNpc(id)
              }}
            >
              {threads[id].displayName}
            </div>
          ))}
        </div>
        <div className="channel-list">
          <div className="channel-label">Meetings</div>
          <div className={`channel ${view === 'zoom' ? 'active' : ''}`} onClick={enterZoom}>
            🎥 Team Sync
          </div>
        </div>
      </aside>

      {view === 'zoom' ? (
        <main className="chat zoom-view">
          <header className="chat-header">
            <span className="dm-name">Team Sync — Q4 Roadmap Review</span>
            <div className="trust-meter" title={`room tension: ${zoom.tension}`}>
              <div className="trust-bar">
                <div
                  className="trust-fill"
                  style={{
                    width: `${zoom.tension}%`,
                    background: zoom.tension >= 65 ? '#2eb67d' : zoom.tension >= 35 ? '#ecb22e' : '#e01e5a',
                  }}
                />
              </div>
              <span className="trust-label">{zoom.resolved ? 'resolved' : 'tension'}</span>
            </div>
          </header>

          <div className="zoom-tiles">
            {['Marcus', 'Priya', 'Devon'].map((name) => (
              <div key={name} className="zoom-tile">
                <div className="zoom-avatar">{name[0]}</div>
                <span>{name}</span>
              </div>
            ))}
          </div>

          <div className="messages zoom-transcript" ref={zoomScrollRef}>
            {zoom.transcript.map((line, i) => (
              <div key={i} className={`zoom-line speaker-${line.speaker.toLowerCase()}`}>
                <strong>{line.speaker}:</strong> {line.text}
              </div>
            ))}
            {zoomSending && <div className="zoom-line speaker-system">...the room reacts...</div>}
          </div>

          <div className="composer">
            <input
              value={zoomDraft}
              onChange={(e) => setZoomDraft(e.target.value)}
              onKeyDown={handleZoomKeyDown}
              placeholder={zoom.resolved ? 'Call resolved.' : 'Raise your hand and say something to the room...'}
              disabled={!sessionId || zoomSending || zoom.resolved}
            />
            <button onClick={sendZoomIntervene} disabled={!sessionId || zoomSending || zoom.resolved || !zoomDraft.trim()}>
              {zoom.resolved ? 'Resolved' : 'Speak'}
            </button>
          </div>

          {lastVerdict && (
            <div className="debug-readout">
              structural: <strong>{String(lastVerdict.names_structural_cause)}</strong> · blame:{' '}
              <strong>{String(lastVerdict.blames_individual)}</strong> · secrecy violation:{' '}
              <strong>{String(lastVerdict.violates_recorded_call_secrecy)}</strong> · Δtension:{' '}
              <strong>{lastVerdict.room_tension_delta}</strong>
            </div>
          )}
        </main>
      ) : (
        <main className="chat">
          <header className="chat-header">
            <span className="dm-name">{thread.displayName}</span>
            <div className="trust-meter" title={`trust_score: ${thread.trustScore}`}>
              <div className="trust-bar">
                <div
                  className="trust-fill"
                  style={{
                    width: `${thread.trustScore}%`,
                    background: thread.trustScore >= 65 ? '#2eb67d' : thread.trustScore >= 40 ? '#ecb22e' : '#e01e5a',
                  }}
                />
              </div>
              <span className="trust-label">{trustLabel}</span>
            </div>
          </header>

          <div className="messages" ref={scrollRef}>
            {thread.messages.map((m, i) => (
              <div key={i} className={`message ${m.role === 'npc' ? 'marcus' : 'user'}`}>
                <div className="avatar">{m.role === 'npc' ? thread.displayName[0] : 'Y'}</div>
                <div className="bubble">{m.text}</div>
              </div>
            ))}
            {isTyping && (
              <div className="message marcus">
                <div className="avatar">{thread.displayName[0]}</div>
                <div className="bubble typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>

          <div className="composer">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={sessionId ? `Message ${thread.displayName}...` : 'Connecting...'}
              disabled={!sessionId || isTyping}
            />
            <button onClick={sendMessage} disabled={!sessionId || isTyping || !draft.trim()}>
              Send
            </button>
          </div>

          {thread.lastMove && (
            <div className="debug-readout">
              last move detected: <strong>{thread.lastMove}</strong>
            </div>
          )}
        </main>
      )}

      <button
        className={`dome-toggle dome-${domeMood}`}
        onClick={() => {
          setIsThimbleOpen((o) => !o)
          setHasUnread(false)
        }}
        title="Thimble"
      >
        <span className="dome-dot" />
        {hasUnread && !isThimbleOpen && <span className="dome-badge" />}
      </button>

      {isThimbleOpen && (
        <aside className="thimble-drawer">
          <header className="thimble-header">
            <span>Thimble</span>
            <button className="thimble-close" onClick={() => setIsThimbleOpen(false)}>
              ×
            </button>
          </header>

          <div className="thimble-messages" ref={thimbleScrollRef}>
            {thimbleMessages.length === 0 && (
              <div className="thimble-empty">
                Private sounding board — nobody in the workspace can see this. Ask if you're stuck.
              </div>
            )}
            {thimbleMessages.map((m, i) => (
              <div key={i} className={`thimble-message ${m.role}`}>
                {m.text}
              </div>
            ))}
            {thimbleTyping && <div className="thimble-message thimble">...</div>}
          </div>

          <div className="composer">
            <input
              value={thimbleDraft}
              onChange={(e) => setThimbleDraft(e.target.value)}
              onKeyDown={handleThimbleKeyDown}
              placeholder="Ask Thimble..."
              disabled={thimbleTyping}
            />
            <button onClick={sendThimbleMessage} disabled={thimbleTyping || !thimbleDraft.trim()}>
              Send
            </button>
          </div>
        </aside>
      )}
    </div>
  )
}

export default App
