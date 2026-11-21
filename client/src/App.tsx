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

interface NpcTurn {
  reply_text: string
  typing_delay_ms: number
  attribution_error_detected: boolean
  empathy_move_type: string
  trust_delta: number
  new_trust_score: number
  unlocked_constraint_id: string
}

const NPC_ORDER: NpcId[] = ['marcus', 'priya', 'devon']

function App() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [threads, setThreads] = useState<Record<NpcId, NpcThread> | null>(null)
  const [activeNpc, setActiveNpc] = useState<NpcId>('marcus')
  const [draft, setDraft] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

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
    </div>
  )
}

export default App
