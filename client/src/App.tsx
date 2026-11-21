import { useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE = 'http://localhost:8787'

interface ChatMessage {
  role: 'user' | 'marcus'
  text: string
}

interface MarcusTurn {
  reply_text: string
  typing_delay_ms: number
  attribution_error_detected: boolean
  empathy_move_type: string
  trust_delta: number
  new_trust_score: number
  unlocked_constraint_id: string
}

function App() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [trustScore, setTrustScore] = useState(20)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'marcus',
      text: "hey. saw dana looped you in on the roadmap call. what's up?",
    },
  ])
  const [draft, setDraft] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const [lastMove, setLastMove] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/session`, { method: 'POST' })
      .then((r) => r.json())
      .then((data) => {
        setSessionId(data.sessionId)
        setTrustScore(data.trustScore)
      })
      .catch(() => {
        setMessages((m) => [
          ...m,
          { role: 'marcus', text: '[connection error — is the server running on :8787?]' },
        ])
      })
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, isTyping])

  async function sendMessage() {
    const text = draft.trim()
    if (!text || !sessionId || isTyping) return

    setMessages((m) => [...m, { role: 'user', text }])
    setDraft('')
    setIsTyping(true)

    try {
      const res = await fetch(`${API_BASE}/api/npc/marcus/${sessionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const turn: MarcusTurn = await res.json()

      await new Promise((resolve) => setTimeout(resolve, Math.min(turn.typing_delay_ms, 3000)))

      setMessages((m) => [...m, { role: 'marcus', text: turn.reply_text }])
      setTrustScore(turn.new_trust_score)
      setLastMove(turn.empathy_move_type)
    } catch (err) {
      setMessages((m) => [...m, { role: 'marcus', text: `[error: ${String(err)}]` }])
    } finally {
      setIsTyping(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') sendMessage()
  }

  const trustLabel =
    trustScore >= 65 ? 'open' : trustScore >= 40 ? 'warming up' : trustScore >= 20 ? 'guarded' : 'shut down'

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="workspace-name">Q4 Roadmap — incident</div>
        <div className="channel-list">
          <div className="channel-label">Direct Messages</div>
          <div className="channel active">Marcus</div>
          <div className="channel disabled">Priya</div>
          <div className="channel disabled">Devon</div>
        </div>
      </aside>

      <main className="chat">
        <header className="chat-header">
          <span className="dm-name">Marcus</span>
          <div className="trust-meter" title={`trust_score: ${trustScore}`}>
            <div className="trust-bar">
              <div
                className="trust-fill"
                style={{ width: `${trustScore}%`, background: trustScore >= 65 ? '#2eb67d' : trustScore >= 40 ? '#ecb22e' : '#e01e5a' }}
              />
            </div>
            <span className="trust-label">{trustLabel}</span>
          </div>
        </header>

        <div className="messages" ref={scrollRef}>
          {messages.map((m, i) => (
            <div key={i} className={`message ${m.role}`}>
              <div className="avatar">{m.role === 'marcus' ? 'M' : 'Y'}</div>
              <div className="bubble">{m.text}</div>
            </div>
          ))}
          {isTyping && (
            <div className="message marcus">
              <div className="avatar">M</div>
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
            placeholder={sessionId ? 'Message Marcus...' : 'Connecting...'}
            disabled={!sessionId || isTyping}
          />
          <button onClick={sendMessage} disabled={!sessionId || isTyping || !draft.trim()}>
            Send
          </button>
        </div>

        {lastMove && (
          <div className="debug-readout">
            last move detected: <strong>{lastMove}</strong>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
