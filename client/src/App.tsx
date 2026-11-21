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

const NPC_ORDER: NpcId[] = ['marcus', 'priya', 'devon']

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
              className={`channel ${id === activeNpc ? 'active' : ''}`}
              onClick={() => setActiveNpc(id)}
            >
              {threads[id].displayName}
            </div>
          ))}
        </div>
      </aside>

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
