import { useEffect, useRef, useState } from 'react'
import './App.css'
import { TICKET, RECORDING_SCRIPT, CONSTRAINT_TO_NPC, PEOPLE } from './content'

const API_BASE = 'http://localhost:8787'

// The right-hand Thimble column is switched off for now; Thimble is reached
// from the button in the call stage instead.
const SHOW_THIMBLE_COLUMN = false

type NpcId = 'marcus' | 'priya' | 'devon' | 'dev_manager' | 'dev_lead' | 'ux_designer' | 'copywriter'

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
  // "dana_left": Dana drops off the call and her DM arrives.
  event?: string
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

interface RetroLine {
  speaker: string
  text: string
  thimbleTrigger?: boolean
}

interface RetroState {
  phase: 'not_started' | 'opening' | 'awaiting_intervene' | 'break' | 'wrapup' | 'resolved'
  tension: number
  resolved: boolean
  transcript: RetroLine[]
  danaReply: string | null
}

interface RetroVerdict {
  validates_without_conceding: boolean
  surfaces_managers_real_need: boolean
  proposes_forward_mechanism: boolean
  takes_a_side: boolean
  leaked_unearned_info: boolean
  room_tension_delta: number
  resolved: boolean
}

interface RetroInterveneResult {
  verdict: RetroVerdict
  retro: RetroState
}

const NPC_ORDER: NpcId[] = ['marcus', 'priya', 'devon']
const RETRO_NPC_ORDER: NpcId[] = ['dev_manager', 'dev_lead', 'ux_designer', 'copywriter']
const PARTICIPANT_COLOR: Record<NpcId, string> = {
  marcus: '#3F6B5E',
  priya: '#F3829A',
  devon: '#E9B949',
  dev_manager: '#3F6B5E',
  dev_lead: '#F3829A',
  ux_designer: '#E9B949',
  copywriter: '#8E7CC3',
}
const RETRO_SPEAKER_COLOR: Record<string, string> = {
  'dev manager': '#3F6B5E',
  'dev lead': '#F3829A',
  'ux designer': '#E9B949',
  copywriter: '#8E7CC3',
  'your manager': '#C0544B',
}
type View = 'dm' | 'dana' | 'zoom' | 'retro' | 'ticket' | 'recording' | 'people'

// Dana's DM, sent as she leaves the opening call. Read-only for now.
const DANA_DM = [
  "hey, thanks for jumping in. that call went sideways fast, and I don't think anyone up there was being malicious. something's just off underneath.",
  "can you check in with Marcus, Priya and Devon before we all have to get back in a room together? I'm not looking for someone to blame, I just want us functional again. you'll have a few hours before I pull everyone back for a follow-up.",
]

function speakerColor(name: string) {
  const key = name.toLowerCase()
  if (key === 'you') return '#F3829A'
  if (key === 'dana') return '#E9B949'
  if (key === 'system' || key === 'room') return '#5C8676'
  if (key === 'thimble') return '#A3CFE0'
  if (RETRO_SPEAKER_COLOR[key]) return RETRO_SPEAKER_COLOR[key]
  return PARTICIPANT_COLOR[key as NpcId] ?? '#5C8676'
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const GAME_START_MINUTES = 16 * 60 + 10 // Monday 4:10pm — right after the call that blew up
const MEETING_MINUTES = GAME_START_MINUTES + 10 * 60 // Team Sync is pinned 10 hours out
const MIN_TICK_MINUTES = 20
const MAX_TICK_MINUTES = 50

function formatGameClock(totalMinutes: number) {
  const dayIndex = Math.floor(totalMinutes / 1440) % 7
  const minuteOfDay = ((totalMinutes % 1440) + 1440) % 1440
  const hours24 = Math.floor(minuteOfDay / 60)
  const minutes = minuteOfDay % 60
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  const ampm = hours24 < 12 ? 'am' : 'pm'
  return {
    day: DAY_NAMES[dayIndex],
    time: `${hours12}:${minutes.toString().padStart(2, '0')}${ampm}`,
    label: `${DAY_NAMES[dayIndex]} ${hours12}:${minutes.toString().padStart(2, '0')}${ampm}`,
  }
}

function handAngles(totalMinutes: number) {
  const minuteOfDay = ((totalMinutes % 1440) + 1440) % 1440
  const hours12 = minuteOfDay / 60
  return {
    hourDeg: (hours12 % 12) * 30,
    minDeg: (minuteOfDay % 60) * 6,
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const audioUrlCache = new Map<string, Promise<string | null>>()
let currentAudio: HTMLAudioElement | null = null
// Call voices start muted; the speaker button in the call header unmutes them.
let voicesMuted = true

function isSpoken(speaker: string, text: string) {
  return speaker !== 'You' && speaker !== 'System' && !/^\[.*\]$/.test(text.trim())
}

function fetchLineAudio(speaker: string, text: string) {
  const key = `${speaker}\n${text}`
  let url = audioUrlCache.get(key)
  if (!url) {
    url = fetch(`${API_BASE}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker, text }),
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null)
    audioUrlCache.set(key, url)
  }
  return url
}

function preloadLines(lines: { speaker: string; text: string }[]) {
  for (const l of lines) if (isSpoken(l.speaker, l.text)) fetchLineAudio(l.speaker, l.text)
}

function stopSpeech() {
  currentAudio?.pause()
  currentAudio = null
}

// How long a line stays up as a caption when it isn't voiced: long enough to read.
function readingTime(text: string) {
  return Math.min(9000, Math.max(1800, text.length * 55))
}

async function speakLine(speaker: string, text: string): Promise<void> {
  if (voicesMuted || !isSpoken(speaker, text)) return sleep(readingTime(text))
  const url = await fetchLineAudio(speaker, text)
  if (!url || voicesMuted) return sleep(readingTime(text))
  return new Promise((resolve) => {
    const audio = new Audio(url)
    currentAudio = audio
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      if (currentAudio === audio) currentAudio = null
      resolve()
    }
    audio.onended = finish
    audio.onerror = finish
    audio.onpause = finish
    // Autoplay can be blocked before the first click; keep the pacing anyway.
    audio.play().catch(() => sleep(readingTime(text)).then(finish))
  })
}

function describeGap(fromMinutes: number, toMinutes: number) {
  const diff = toMinutes - fromMinutes
  const hours = Math.floor(diff / 60)
  const mins = diff % 60
  if (hours <= 0) return `${mins}m later`
  if (mins === 0) return `${hours}h later`
  return `${hours}h ${mins}m later`
}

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

  const [view, setView] = useState<View>('zoom')
  const [zoom, setZoom] = useState<ZoomState>({ started: false, tension: 60, resolved: false, transcript: [] })
  const [zoomDraft, setZoomDraft] = useState('')
  const [zoomSending, setZoomSending] = useState(false)
  const [lastVerdict, setLastVerdict] = useState<ZoomInterveneResult['verdict'] | null>(null)

  const [retro, setRetro] = useState<RetroState>({ phase: 'not_started', tension: 60, resolved: false, transcript: [], danaReply: null })
  const [retroDraft, setRetroDraft] = useState('')
  const [retroSending, setRetroSending] = useState(false)
  const [lastRetroVerdict, setLastRetroVerdict] = useState<RetroVerdict | null>(null)
  const [retroThimbleFired, setRetroThimbleFired] = useState(false)
  const [danaDraft, setDanaDraft] = useState('')
  const [danaSending, setDanaSending] = useState(false)
  const retroScrollRef = useRef<HTMLDivElement>(null)
  const [callSeconds, setCallSeconds] = useState(0)
  const [speakingName, setSpeakingName] = useState<string | null>(null)
  // The line being said right now. It shows as a caption on the stage and only
  // joins the transcript once it has finished.
  const [liveCaption, setLiveCaption] = useState<{ speaker: string; text: string } | null>(null)
  const zoomStartedRef = useRef(false)
  const retroStartedRef = useRef(false)
  const [isMicOpen, setIsMicOpen] = useState(false)
  const [handRaised, setHandRaised] = useState(false)
  const [meetingTab, setMeetingTab] = useState<'transcription' | 'chatHistory'>('transcription')
  const [openTileMenu, setOpenTileMenu] = useState<string | null>(null)
  const [overlayPersonId, setOverlayPersonId] = useState<string | null>(null)
  const [isPeopleOverlayOpen, setIsPeopleOverlayOpen] = useState(false)
  const [isTicketOverlayOpen, setIsTicketOverlayOpen] = useState(false)
  const [mutedOthers, setMutedOthers] = useState<Record<string, boolean>>({})
  const zoomScrollRef = useRef<HTMLDivElement>(null)

  const [gameMinutes, setGameMinutes] = useState(MEETING_MINUTES)
  const [clockTick, setClockTick] = useState(0)
  const [windCutscene, setWindCutscene] = useState<{ from: number; to: number } | null>(null)

  const [unlockedNpcs, setUnlockedNpcs] = useState<Set<NpcId>>(new Set())
  // Team Sync opens on a waiting room; the call starts only once you join.
  const [hasJoinedZoom, setHasJoinedZoom] = useState(false)
  const hasJoinedZoomRef = useRef(false)
  const [danaInCall, setDanaInCall] = useState(true)
  const [danaDmArrived, setDanaDmArrived] = useState(false)
  const [danaDmUnread, setDanaDmUnread] = useState(false)
  const [danaToastDismissed, setDanaToastDismissed] = useState(false)

  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isMeetingSideOpen, setIsMeetingSideOpen] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(!voicesMuted)

  const [recordingPlaying, setRecordingPlaying] = useState(false)
  const [recordingPosition, setRecordingPosition] = useState(0)
  const recordingDuration = RECORDING_SCRIPT[RECORDING_SCRIPT.length - 1].t + 6
  const recordingScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/session`, { method: 'POST' })
      .then((r) => r.json())
      .then((data) => {
        setSessionId(data.sessionId)
        const initial: Record<string, NpcThread> = {}
        for (const id of [...NPC_ORDER, ...RETRO_NPC_ORDER]) {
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
            [...NPC_ORDER, ...RETRO_NPC_ORDER].map((id) => [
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

  // Hold the call until the player joins from the waiting room.
  useEffect(() => {
    if (view === 'zoom' && sessionId && !zoom.started && hasJoinedZoom) {
      beginZoomSession()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sessionId, hasJoinedZoom])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [threads, activeNpc, isTyping])

  useEffect(() => {
    thimbleScrollRef.current?.scrollTo({ top: thimbleScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [thimbleMessages, thimbleTyping, isThimbleOpen])

  useEffect(() => {
    zoomScrollRef.current?.scrollTo({ top: zoomScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [zoom, view, meetingTab])

  useEffect(() => {
    retroScrollRef.current?.scrollTo({ top: retroScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [retro, view])

  useEffect(() => {
    if (retroThimbleFired) return
    const trigger = retro.transcript.find((l) => l.thimbleTrigger)
    if (!trigger) return
    setDomeMood('alert_tension')
    setThimbleMessages((m) => [
      ...m,
      { role: 'thimble', text: "Hey — I think you need to step in. These two are the tech leads, they need to land somewhere." },
    ])
    setIsThimbleOpen(true)
    setHasUnread(false)
    setRetroThimbleFired(true)
  }, [retro.transcript, retroThimbleFired])

  // The call keeps running (and its clock ticking) while you're in DMs.
  useEffect(() => {
    if (!zoom.started || zoom.resolved) return
    const t = setInterval(() => setCallSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [zoom.started, zoom.resolved])

  useEffect(() => {
    setSpeakingName(liveCaption && liveCaption.speaker !== 'System' ? liveCaption.speaker : null)
  }, [liveCaption])

  useEffect(() => {
    if (!recordingPlaying) return
    const t = setInterval(() => {
      setRecordingPosition((p) => {
        if (p + 1 >= recordingDuration) {
          setRecordingPlaying(false)
          return recordingDuration
        }
        return p + 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [recordingPlaying, recordingDuration])

  useEffect(() => {
    recordingScrollRef.current?.scrollTo({ top: recordingScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [recordingPosition])

  function formatCallTime(totalSeconds: number) {
    const m = Math.floor(totalSeconds / 60)
    const s = totalSeconds % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  // Plays call lines one at a time: each is captioned (and voiced, if unmuted)
  // while it's said, then moved into the transcript.
  async function playCallLines(
    lines: { speaker: string; text: string }[],
    append: (line: { speaker: string; text: string }) => void,
  ) {
    try {
      for (const line of lines) {
        setLiveCaption(line)
        await speakLine(line.speaker, line.text)
        setLiveCaption(null)
        append(line)
      }
    } finally {
      setLiveCaption(null)
    }
  }

  function appendZoomLine(line: ZoomLine) {
    setZoom((z) => ({ ...z, transcript: [...z.transcript, line] }))
    if (line.event === 'dana_left') {
      setDanaInCall(false)
      setDanaDmArrived(true)
      setDanaDmUnread(true)
    }
  }

  function joinZoom() {
    hasJoinedZoomRef.current = true
    setHasJoinedZoom(true)
  }

  function toggleVoices() {
    voicesMuted = voiceEnabled
    if (voiceEnabled) stopSpeech()
    setVoiceEnabled((v) => !v)
  }

  async function beginZoomSession() {
    setView('zoom')
    if (!hasJoinedZoomRef.current) return
    if (!sessionId || zoom.started || zoomStartedRef.current) return
    zoomStartedRef.current = true
    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/start`, { method: 'POST' })
      const data: ZoomState = await res.json()
      const fullTranscript = data.transcript
      setZoom({ ...data, transcript: [] })
      preloadLines(fullTranscript)
      await playCallLines(fullTranscript, appendZoomLine)
      setSpeakingName(null)
    } catch {
      zoomStartedRef.current = false
      // leave zoom state as-is; the composer will surface errors on first send
    }
  }

  function enterZoom() {
    if (view === 'zoom') return
    if (gameMinutes < MEETING_MINUTES) {
      setWindCutscene({ from: gameMinutes, to: MEETING_MINUTES })
      setTimeout(() => {
        setGameMinutes(MEETING_MINUTES)
        setWindCutscene(null)
        beginZoomSession()
      }, 2000)
    } else {
      beginZoomSession()
    }
  }

  async function sendZoomIntervene() {
    const text = zoomDraft.trim()
    if (!text || !sessionId || zoomSending || zoom.resolved) return

    setZoomDraft('')
    setZoomSending(true)
    let baseLength = 0
    setZoom((z) => {
      baseLength = z.transcript.length + 1
      return { ...z, transcript: [...z.transcript, { speaker: 'You', text }] }
    })

    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/intervene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: ZoomInterveneResult = await res.json()
      const newLines = data.zoom.transcript.slice(baseLength)
      preloadLines(newLines)
      await playCallLines(newLines, appendZoomLine)
      setSpeakingName(null)
      setZoom((z) => ({ ...z, tension: data.zoom.tension, resolved: data.zoom.resolved }))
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

  async function beginRetroSession() {
    setView('retro')
    if (!sessionId || retro.phase !== 'not_started' || retroStartedRef.current) return
    retroStartedRef.current = true
    try {
      const res = await fetch(`${API_BASE}/api/retro/${sessionId}/start`, { method: 'POST' })
      const data: RetroState = await res.json()
      const fullTranscript = data.transcript
      setRetro({ ...data, transcript: [] })
      preloadLines(fullTranscript)
      await playCallLines(fullTranscript, (line) => setRetro((r) => ({ ...r, transcript: [...r.transcript, line] })))
      setSpeakingName(null)
    } catch {
      retroStartedRef.current = false
      // leave retro state as-is; the composer will surface errors on first send
    }
  }

  function enterRetro() {
    if (view === 'retro') return
    beginRetroSession()
  }

  async function sendRetroIntervene() {
    const text = retroDraft.trim()
    if (!text || !sessionId || retroSending || retro.phase !== 'awaiting_intervene') return

    setRetroDraft('')
    setRetroSending(true)
    let baseLength = 0
    setRetro((r) => {
      baseLength = r.transcript.length + 1
      return { ...r, transcript: [...r.transcript, { speaker: 'You', text }] }
    })

    try {
      const res = await fetch(`${API_BASE}/api/retro/${sessionId}/intervene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: RetroInterveneResult = await res.json()
      const newLines = data.retro.transcript.slice(baseLength)
      preloadLines(newLines)
      await playCallLines(newLines, (line) => setRetro((r) => ({ ...r, transcript: [...r.transcript, line] })))
      setSpeakingName(null)
      setRetro((r) => ({ ...r, phase: data.retro.phase, tension: data.retro.tension, resolved: data.retro.resolved }))
      setLastRetroVerdict(data.verdict)
    } catch (err) {
      setRetro((r) => ({ ...r, transcript: [...r.transcript, { speaker: 'System', text: `[error: ${String(err)}]` }] }))
    } finally {
      setRetroSending(false)
    }
  }

  async function resumeRetro() {
    if (!sessionId || retro.phase !== 'break') return
    try {
      const res = await fetch(`${API_BASE}/api/retro/${sessionId}/resume`, { method: 'POST' })
      if (!res.ok) throw new Error(await res.text())
      const data: RetroState = await res.json()
      setRetro(data)
    } catch (err) {
      setRetro((r) => ({ ...r, transcript: [...r.transcript, { speaker: 'System', text: `[error: ${String(err)}]` }] }))
    }
  }

  async function sendRetroWrapup() {
    const text = retroDraft.trim()
    if (!text || !sessionId || retroSending || retro.phase !== 'wrapup') return

    setRetroDraft('')
    setRetroSending(true)
    let baseLength = 0
    setRetro((r) => {
      baseLength = r.transcript.length + 1
      return { ...r, transcript: [...r.transcript, { speaker: 'You', text }] }
    })

    try {
      const res = await fetch(`${API_BASE}/api/retro/${sessionId}/wrapup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: RetroInterveneResult = await res.json()
      const newLines = data.retro.transcript.slice(baseLength)
      preloadLines(newLines)
      await playCallLines(newLines, (line) => setRetro((r) => ({ ...r, transcript: [...r.transcript, line] })))
      setSpeakingName(null)
      setRetro((r) => ({ ...r, phase: data.retro.phase, tension: data.retro.tension, resolved: data.retro.resolved }))
      setLastRetroVerdict(data.verdict)
    } catch (err) {
      setRetro((r) => ({ ...r, transcript: [...r.transcript, { speaker: 'System', text: `[error: ${String(err)}]` }] }))
    } finally {
      setRetroSending(false)
    }
  }

  function handleRetroKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      if (retro.phase === 'awaiting_intervene') sendRetroIntervene()
      else if (retro.phase === 'wrapup') sendRetroWrapup()
    }
  }

  async function sendDanaMessage() {
    const text = danaDraft.trim()
    if (!text || !sessionId || danaSending || retro.phase !== 'resolved' || retro.danaReply) return

    setDanaSending(true)
    try {
      const res = await fetch(`${API_BASE}/api/retro/${sessionId}/dana-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: { reply: string } = await res.json()
      setRetro((r) => ({ ...r, danaReply: data.reply }))
    } catch (err) {
      setRetro((r) => ({ ...r, danaReply: `[error: ${String(err)}]` }))
    } finally {
      setDanaSending(false)
    }
  }

  function handleDanaKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') sendDanaMessage()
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

      const tick = MIN_TICK_MINUTES + Math.floor(Math.random() * (MAX_TICK_MINUTES - MIN_TICK_MINUTES + 1))
      setGameMinutes((m) => m + tick)
      setClockTick((c) => c + 1)

      if (turn.unlocked_constraint_id && turn.unlocked_constraint_id !== 'none') {
        const unlockedNpc = CONSTRAINT_TO_NPC[turn.unlocked_constraint_id]
        if (unlockedNpc) setUnlockedNpcs((s) => new Set(s).add(unlockedNpc))
      }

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

  // Messages + composer, shared by the Thimble column and the in-call popover.
  const thimbleChat = (
    <>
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
    </>
  )

  function openThimble() {
    setIsThimbleOpen(true)
    setHasUnread(false)
  }

  // In calls, Thimble's button sits at the right end of the call controls.
  // Opening it puts the chat beside the stage, same height, and the stage
  // narrows to make room.
  const thimblePanel = isThimbleOpen && (
    <div className="thimble-panel" role="dialog" aria-label="Thimble">
      <header className="thimble-popover-header">
        <span className={`thimble-avatar dome-${domeMood}`} />
        <span>Thimble</span>
        <button className="thimble-collapse" aria-label="Close Thimble" onClick={() => setIsThimbleOpen(false)}>
          ×
        </button>
      </header>
      {thimbleChat}
    </div>
  )

  const stageThimble = (
    <button
      className={`stage-thimble-btn ${isThimbleOpen ? 'open' : ''}`}
      aria-label={isThimbleOpen ? 'Close Thimble' : 'Ask Thimble'}
      aria-expanded={isThimbleOpen}
      title="Ask Thimble"
      onClick={() => (isThimbleOpen ? setIsThimbleOpen(false) : openThimble())}
    >
      <span className={`thimble-avatar dome-${domeMood}`} />
      {hasUnread && !isThimbleOpen && <span className="dome-badge" />}
    </button>
  )

  const selfTile = (
    <div className="participant-tile self">
      <div className="participant-card">
        <div className="participant-avatar self-avatar">You</div>
        <div className="participant-name">You</div>
      </div>
    </div>
  )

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
      {view !== 'zoom' && view !== 'retro' && (
        <button className="hamburger-btn" aria-label="Open menu" onClick={() => setIsSidebarOpen(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2.2" strokeLinecap="round">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
      )}
      {isSidebarOpen && <div className="mobile-backdrop" onClick={() => setIsSidebarOpen(false)} />}
      {view !== 'zoom' && view !== 'retro' && (
      <aside className={`sidebar ${isSidebarOpen ? 'mobile-open' : ''}`} onClick={() => setIsSidebarOpen(false)}>
        <div className="workspace-name">Q4 Roadmap — incident</div>
        <div className="sidebar-clock" key={clockTick}>
          <MiniClock minutes={gameMinutes} />
          <span className="sidebar-clock-label">{formatGameClock(gameMinutes).label}</span>
        </div>
        <div className="channel-list">
          <div className={`channel channel-people ${view === 'people' ? 'active' : ''}`} onClick={() => setView('people')}>
            👥 Who's who
          </div>
        </div>
        <div className="channel-list">
          <div className="channel-label">Direct Messages</div>
          {danaDmArrived && (
            <div
              className={`channel ${view === 'dana' ? 'active' : ''} ${danaDmUnread ? 'unread' : ''}`}
              onClick={() => {
                setView('dana')
                setDanaDmUnread(false)
              }}
            >
              Dana Kwon
              {danaDmUnread && <span className="channel-unread-dot" aria-label="unread" />}
            </div>
          )}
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
          <div className="channel-label">Retro</div>
          {RETRO_NPC_ORDER.map((id) => (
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
          <div className={`channel ${view === 'retro' ? 'active' : ''}`} onClick={enterRetro}>
            🔄 Sprint Retro
          </div>
        </div>
        <div className="channel-list">
          <div className="channel-label">Investigation</div>
          <div className={`channel ${view === 'ticket' ? 'active' : ''}`} onClick={() => setView('ticket')}>
            📋 {TICKET.key}
          </div>
          <div className={`channel ${view === 'recording' ? 'active' : ''}`} onClick={() => setView('recording')}>
            📼 Monday's call
          </div>
        </div>
      </aside>
      )}

      {view === 'people' ? (
        <main className="chat people-view">
          <header className="chat-header">
            <span className="dm-name">Who's who</span>
          </header>
          <div className="people-body">
            {PEOPLE.map((p) => (
              <div key={p.id} className="person-card">
                <div className="person-avatar">{p.name[0]}</div>
                <div className="person-info">
                  <div className="person-head">
                    <strong>{p.name}</strong>
                    <span className="person-title">{p.title}</span>
                  </div>
                  <div className="person-team">{p.team}</div>
                  <p className="person-relationship">{p.relationship}</p>
                  <p className="person-what">{p.whatHappened}</p>
                </div>
              </div>
            ))}
          </div>
        </main>
      ) : view === 'zoom' && !hasJoinedZoom ? (
        <main className="waiting-room">
          <div className="waiting-card">
            <div className="waiting-preview">
              <div className="waiting-self-avatar">You</div>
              <div className="waiting-preview-controls">
                <button
                  className={`icon-btn ${!isMicOpen ? 'active' : ''}`}
                  aria-label={isMicOpen ? 'Mute mic' : 'Unmute mic'}
                  title={isMicOpen ? 'Mute mic' : 'Unmute mic'}
                  onClick={() => setIsMicOpen((o) => !o)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2">
                    <rect x="9" y="2" width="6" height="11" rx="3" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <path d="M12 19v3" />
                    {!isMicOpen && <path d="M3 3l18 18" />}
                  </svg>
                </button>
                <button
                  className={`icon-btn ${!voiceEnabled ? 'active' : ''}`}
                  aria-label={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                  title={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                  onClick={toggleVoices}
                >
                  {voiceEnabled ? '🔊' : '🔇'}
                </button>
              </div>
            </div>

            <div className="waiting-info">
              <div className="waiting-eyebrow">Ready to join?</div>
              <h1 className="waiting-title">Team Sync: Q4 Roadmap Review</h1>
              <div className="waiting-agenda">Agenda: get the roadmap sprint back on track</div>

              <div className="waiting-attendees">
                <div className="waiting-avatars">
                  {['Dana', 'Priya', 'Marcus', 'Devon'].map((name) => (
                    <span key={name} className="waiting-avatar" style={{ background: speakerColor(name) }} title={name}>
                      {name[0]}
                    </span>
                  ))}
                </div>
                <span>Dana, Priya, Marcus and Devon are in the call</span>
              </div>

              <div className="waiting-status">
                Mic {isMicOpen ? 'on' : 'off'} · Voices {voiceEnabled ? 'on' : 'off'}, captions always on
              </div>

              <button className="waiting-join-btn" onClick={joinZoom} disabled={!sessionId}>
                {sessionId ? 'Join meeting' : 'Connecting…'}
              </button>

              <div className="onboarding-rules">
                <div className="onboarding-rules-label">How this works</div>
                <ul>
                  <li>Ask about what's going on, don't accuse. People open up when they feel understood, not interrogated.</li>
                  <li>
                    Check <strong>Who's who</strong>, the <strong>{TICKET.key}</strong> ticket, and{' '}
                    <strong>Monday's call</strong> recording for context before you dive into DMs.
                  </li>
                  <li>Thimble, the button in the corner of a call, is your private sounding board. It never spoils anything you haven't earned.</li>
                  <li>Time passes as you talk. Team Sync is pinned a fixed number of hours out, ready or not.</li>
                </ul>
              </div>
            </div>
          </div>
        </main>
      ) : view === 'dana' ? (
        <main className="chat">
          <header className="chat-header">
            <span className="dm-name">Dana Kwon</span>
          </header>
          <div className="messages">
            {DANA_DM.map((text, i) => (
              <div key={i} className="message marcus">
                <div className="avatar" style={{ background: speakerColor('Dana'), color: '#17372E' }}>D</div>
                <div className="bubble">{text}</div>
              </div>
            ))}
          </div>
          <div className="dm-readonly-note">Dana is in another meeting. You can't reply here yet.</div>
        </main>
      ) : view === 'zoom' ? (
        <main className="chat audio-call">
          <header className="call-topbar">
            <div className="call-topbar-left">
              <span className="call-title">
                <span className="rec-dot" />
                Team Sync — Q4 Roadmap Review
              </span>
              <span className="call-subtitle">Agenda: get the roadmap sprint back on track</span>
            </div>
            <div className="call-topbar-right">
              <span className="call-timer">{zoom.started ? formatCallTime(callSeconds) : '0:00'}</span>
              <button
                className="meeting-side-toggle-btn voice-toggle-btn"
                aria-label={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                title={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                onClick={toggleVoices}
              >
                {voiceEnabled ? '🔊' : '🔇'}
              </button>
              <button className="meeting-side-toggle-btn" aria-label="Show transcript" onClick={() => setIsMeetingSideOpen(true)}>
                💬
              </button>
              <button className="end-meeting-btn" onClick={() => { stopSpeech(); setView('people') }}>
                End meeting
              </button>
            </div>
          </header>

          {isMeetingSideOpen && <div className="mobile-backdrop" onClick={() => setIsMeetingSideOpen(false)} />}
          <div className="meeting-body">
            <div className="meeting-main">
              <div className="participant-row">
                {danaInCall && (
                  <div
                    className={`participant-tile ${speakingName === 'Dana' ? 'on-stage' : ''}`}
                    aria-hidden={speakingName === 'Dana'}
                  >
                    <div className="participant-card" style={{ cursor: 'default' }}>
                      <div className="participant-avatar" style={{ background: speakerColor('Dana'), color: '#17372E' }}>
                        D
                      </div>
                      <div className="participant-name">Dana</div>
                      <div className="participant-title">Manager</div>
                    </div>
                  </div>
                )}
                {NPC_ORDER.map((id) => {
                  const name = threads[id].displayName
                  const onStage = speakingName === name
                  const color = PARTICIPANT_COLOR[id] ?? '#5C8676'
                  const isMuted = !!mutedOthers[id]
                  const title = PEOPLE.find((p) => p.id === id)?.title
                  return (
                    <div
                      key={id}
                      className={`participant-tile ${onStage ? 'on-stage' : ''}`}
                      aria-hidden={onStage}
                      onClick={() => setOverlayPersonId(id)}
                    >
                      <div className="participant-card">
                        <div className="participant-avatar" style={{ background: color, color: '#17372E' }}>
                          {name[0]}
                        </div>
                        <div className="participant-name">{name}</div>
                        {title && <div className="participant-title">{title}</div>}

                        <button
                          className="tile-icon-btn overflow"
                          aria-label={`More options for ${name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setOpenTileMenu((m) => (m === id ? null : id))
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="#F6F1E7">
                            <circle cx="5" cy="12" r="1.8" />
                            <circle cx="12" cy="12" r="1.8" />
                            <circle cx="19" cy="12" r="1.8" />
                          </svg>
                        </button>

                        <button
                          className="tile-icon-btn chat"
                          aria-label={`Message ${name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setOpenTileMenu(null)
                            setView('dm')
                            setActiveNpc(id)
                          }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </button>
                      </div>

                      {openTileMenu === id && (
                        <div className="tile-menu" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              setMutedOthers((m) => ({ ...m, [id]: !m[id] }))
                              setOpenTileMenu(null)
                            }}
                          >
                            {isMuted ? `Unmute ${name}` : `Mute ${name}`}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
                {selfTile}
              </div>

              <div className="stage-row">
              <div className="stage">
                {speakingName && speakingName !== 'You' ? (
                  <div className="stage-speaker">
                    <div className="stage-avatar">{speakingName[0]}</div>
                    <div className="stage-pill">{speakingName} is speaking</div>
                  </div>
                ) : (
                  <div className="stage-empty">{zoom.resolved ? 'Call resolved.' : 'Waiting for someone to speak…'}</div>
                )}

                {liveCaption && (
                  <div className="stage-caption" aria-live="polite">
                    {liveCaption.speaker !== 'System' && <span className="stage-caption-speaker">{liveCaption.speaker}</span>}
                    <span className="stage-caption-text">{liveCaption.text}</span>
                  </div>
                )}
              </div>
              {thimblePanel}
              </div>

              <div className="meeting-controls">
                <button
                  className={`icon-btn ${!isMicOpen ? 'active' : ''}`}
                  aria-label={isMicOpen ? 'Mute' : 'Unmute'}
                  onClick={() => setIsMicOpen((o) => !o)}
                  disabled={zoom.resolved}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2">
                    {isMicOpen ? (
                      <>
                        <rect x="9" y="2" width="6" height="11" rx="3" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <path d="M12 19v3" />
                      </>
                    ) : (
                      <>
                        <path d="M3 3l18 18" />
                        <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6" />
                        <path d="M19 10v2a7 7 0 0 1-11.3 5.5" />
                        <path d="M12 19v3" />
                      </>
                    )}
                  </svg>
                </button>
                <button
                  className={`icon-btn ${handRaised ? 'active' : ''}`}
                  aria-label="Raise hand"
                  onClick={() => setHandRaised((h) => !h)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2">
                    <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11.5V6a1.5 1.5 0 0 1 3 0v8M8 11.5 6.5 10a1.6 1.6 0 0 0-2.3 2.2L8 17a5 5 0 0 0 4 2h2a5 5 0 0 0 5-5v-3" />
                  </svg>
                </button>
                <button
                  className={`icon-btn ${isPeopleOverlayOpen ? 'active' : ''}`}
                  aria-label="Who's who"
                  title="Who's who"
                  onClick={() => setIsPeopleOverlayOpen((o) => !o)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </button>
                <button className="icon-btn leave-btn" aria-label="Leave meeting" onClick={() => { stopSpeech(); setView('people') }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12.5c1.8-4 4.8-6 8-6s6.2 2 8 6" />
                    <path d="M2 2l20 20" />
                  </svg>
                </button>
                {stageThimble}
              </div>
            </div>

            <div className={`meeting-side ${isMeetingSideOpen ? 'mobile-open' : ''}`}>
              <div className="meeting-tabs">
                <button className={meetingTab === 'transcription' ? 'active' : ''} onClick={() => setMeetingTab('transcription')}>
                  Transcription
                </button>
                <button className={meetingTab === 'chatHistory' ? 'active' : ''} onClick={() => setMeetingTab('chatHistory')}>
                  Chat History
                </button>
                <button className="meeting-side-close-btn" aria-label="Close transcript" onClick={() => setIsMeetingSideOpen(false)}>
                  ×
                </button>
              </div>

              {meetingTab === 'transcription' ? (
                <div className="captions" ref={zoomScrollRef}>
                  {zoom.transcript.map((line, i) => {
                    const isLast = i === zoom.transcript.length - 1 && !zoomSending && !liveCaption
                    return (
                      <div
                        key={i}
                        className={`caption-line speaker-${line.speaker.toLowerCase()} ${isLast ? 'caption-current' : 'caption-past'}`}
                      >
                        <div className="caption-avatar" style={{ background: speakerColor(line.speaker) }}>
                          {line.speaker[0]}
                        </div>
                        <div className="caption-bubble">
                          <span className="caption-speaker">{line.speaker}</span>
                          <span className="caption-text">{line.text}</span>
                        </div>
                      </div>
                    )
                  })}
                  {zoomSending && !liveCaption && (
                    <div className="caption-line caption-current speaker-system">
                      <div className="caption-avatar" style={{ background: speakerColor('Room') }}>
                        R
                      </div>
                      <div className="caption-bubble">
                        <span className="caption-speaker">Room</span>
                        <span className="caption-text">...reacting...</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="captions">
                  {thimbleMessages.length === 0 ? (
                    <div className="stage-empty">Past messages with Thimble appear here.</div>
                  ) : (
                    thimbleMessages.map((m, i) => {
                      const speaker = m.role === 'you' ? 'You' : 'Thimble'
                      return (
                        <div key={i} className={`caption-line ${m.role === 'you' ? 'speaker-you' : ''}`}>
                          <div className="caption-avatar" style={{ background: speakerColor(speaker) }}>
                            {speaker[0]}
                          </div>
                          <div className="caption-bubble">
                            <span className="caption-speaker">{speaker}</span>
                            <span className="caption-text">{m.text}</span>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              )}

              {lastVerdict && (
                <div className="decisions-strip">
                  <div className="decisions-label">Last read</div>
                  <div style={{ fontSize: 12 }}>
                    structural cause: <strong>{String(lastVerdict.names_structural_cause)}</strong> · Δtension{' '}
                    <strong>{lastVerdict.room_tension_delta}</strong>
                  </div>
                </div>
              )}


              <div className="team-composer">
                <input
                  value={zoomDraft}
                  onChange={(e) => setZoomDraft(e.target.value)}
                  onKeyDown={handleZoomKeyDown}
                  placeholder={
                    zoom.resolved ? 'Call resolved.' : isMicOpen ? 'Say something to the room…' : 'Unmute to speak…'
                  }
                  disabled={!sessionId || zoomSending || zoom.resolved || !isMicOpen}
                />
                <button onClick={sendZoomIntervene} disabled={!sessionId || zoomSending || zoom.resolved || !isMicOpen || !zoomDraft.trim()}>
                  Send
                </button>
              </div>
            </div>
          </div>

          {overlayPersonId && (
            <div className="person-overlay" onClick={() => setOverlayPersonId(null)}>
              {(() => {
                const p = PEOPLE.find((person) => person.id === overlayPersonId)
                if (!p) return null
                return (
                  <div className="onboarding-card person-overlay-card" onClick={(e) => e.stopPropagation()}>
                    <div className="person-card">
                      <div className="person-avatar">{p.name[0]}</div>
                      <div className="person-info">
                        <div className="person-head">
                          <strong>{p.name}</strong>
                          <span className="person-title">{p.title}</span>
                        </div>
                        <div className="person-team">{p.team}</div>
                        <p className="person-relationship">{p.relationship}</p>
                        <p className="person-what">{p.whatHappened}</p>
                      </div>
                    </div>
                    <button className="onboarding-dismiss" onClick={() => setOverlayPersonId(null)}>
                      Close
                    </button>
                  </div>
                )
              })()}
            </div>
          )}

          {isPeopleOverlayOpen && (
            <div className="person-overlay" onClick={() => setIsPeopleOverlayOpen(false)}>
              <div className="onboarding-card people-overlay-card" onClick={(e) => e.stopPropagation()}>
                <div className="chat-header" style={{ padding: '0 0 14px' }}>
                  <span className="dm-name">Who's who</span>
                </div>
                <div className="people-body">
                  {PEOPLE.map((p) => (
                    <div key={p.id} className="person-card">
                      <div className="person-avatar">{p.name[0]}</div>
                      <div className="person-info">
                        <div className="person-head">
                          <strong>{p.name}</strong>
                          <span className="person-title">{p.title}</span>
                        </div>
                        <div className="person-team">{p.team}</div>
                        <p className="person-relationship">{p.relationship}</p>
                        <p className="person-what">{p.whatHappened}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <button className="onboarding-dismiss" onClick={() => setIsPeopleOverlayOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          )}

          {isTicketOverlayOpen && (
            <div className="person-overlay" onClick={() => setIsTicketOverlayOpen(false)}>
              <div className="onboarding-card ticket-overlay-card" onClick={(e) => e.stopPropagation()}>
                <div className="chat-header" style={{ padding: '0 0 14px' }}>
                  <span className="dm-name">
                    {TICKET.key} <span className="ticket-status">{TICKET.status}</span>
                  </span>
                </div>
                <div className="ticket-body" style={{ padding: 0 }}>
                  <h2 className="ticket-title">{TICKET.title}</h2>
                  <div className="ticket-meta">
                    <span>
                      Reporter <strong>{TICKET.reporter}</strong>
                    </span>
                    <span>
                      Assignee <strong>{TICKET.assignee}</strong>
                    </span>
                  </div>
                  <p className="ticket-description">{TICKET.description}</p>
                  <div className="ticket-comments">
                    <div className="ticket-comments-label">Comments ({TICKET.comments.length})</div>
                    {TICKET.comments.map((c) => {
                      const locked = c.requiresNpc && !unlockedNpcs.has(c.requiresNpc)
                      return (
                        <div key={c.id} className={`ticket-comment ${locked ? 'locked' : ''}`}>
                          <div className="ticket-comment-avatar">{locked ? '🔒' : c.author[0]}</div>
                          <div className="ticket-comment-body">
                            <div className="ticket-comment-head">
                              <strong>{locked ? '???' : c.author}</strong>
                              <span className="ticket-comment-role">{locked ? 'locked' : c.role}</span>
                            </div>
                            <p>
                              {locked
                                ? `Locked — comment will surface once you understand why ${c.requiresNpc![0].toUpperCase()}${c.requiresNpc!.slice(1)} acted the way they did.`
                                : c.body}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                <button className="onboarding-dismiss" onClick={() => setIsTicketOverlayOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          )}
        </main>
      ) : view === 'retro' ? (
        <main className="chat audio-call">
          <header className="call-topbar">
            <div className="call-topbar-left">
              <span className="call-title">
                <span className="rec-dot" />
                Sprint Retro
              </span>
              <span className="call-subtitle">Agenda: why we missed committed points, three sprints running</span>
            </div>
            <div className="call-topbar-right">
              <span className="call-timer">
                {retro.phase === 'break'
                  ? 'On hold'
                  : retro.phase === 'resolved'
                    ? 'Ended'
                    : retro.phase === 'not_started'
                      ? '0:00'
                      : 'Live'}
              </span>
              <button
                className="meeting-side-toggle-btn voice-toggle-btn"
                aria-label={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                title={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                onClick={toggleVoices}
              >
                {voiceEnabled ? '🔊' : '🔇'}
              </button>
              <button className="meeting-side-toggle-btn" aria-label="Show transcript" onClick={() => setIsMeetingSideOpen(true)}>
                💬
              </button>
              <button className="end-meeting-btn" onClick={() => { stopSpeech(); setView('people') }}>
                End meeting
              </button>
            </div>
          </header>

          {isMeetingSideOpen && <div className="mobile-backdrop" onClick={() => setIsMeetingSideOpen(false)} />}
          <div className="meeting-body">
            <div className="meeting-main">
              <div className="participant-row">
                {RETRO_NPC_ORDER.map((id) => {
                  const name = threads[id].displayName
                  const onStage = speakingName === name
                  const color = PARTICIPANT_COLOR[id] ?? '#5C8676'
                  const title = PEOPLE.find((p) => p.id === id)?.title
                  return (
                    <div key={id} className={`participant-tile ${onStage ? 'on-stage' : ''}`} aria-hidden={onStage} onClick={() => setOverlayPersonId(id)}>
                      <div className="participant-card">
                        <div className="participant-avatar" style={{ background: color, color: '#17372E' }}>
                          {name[0]}
                        </div>
                        <div className="participant-name">{name}</div>
                        {title && <div className="participant-title">{title}</div>}
                        <button
                          className="tile-icon-btn chat"
                          aria-label={`Message ${name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setView('dm')
                            setActiveNpc(id)
                          }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  )
                })}
                {selfTile}
              </div>

              <div className="stage-row">
              <div className="stage">
                {retro.phase === 'break' ? (
                  <div className="stage-empty">Meeting on hold — DM whoever you want to talk to, then resume.</div>
                ) : retro.phase === 'resolved' ? (
                  <div className="stage-empty">Retro ended.</div>
                ) : retro.phase === 'not_started' ? (
                  <div className="stage-empty">Waiting for the call to start…</div>
                ) : speakingName && speakingName !== 'You' ? (
                  <div className="stage-speaker">
                    <div className="stage-avatar">{speakingName[0]}</div>
                    <div className="stage-pill">{speakingName} is speaking</div>
                  </div>
                ) : (
                  <div className="stage-empty">Waiting for someone to speak…</div>
                )}
                {liveCaption && (
                  <div className="stage-caption" aria-live="polite">
                    {liveCaption.speaker !== 'System' && <span className="stage-caption-speaker">{liveCaption.speaker}</span>}
                    <span className="stage-caption-text">{liveCaption.text}</span>
                  </div>
                )}
              </div>
              {thimblePanel}
              </div>

              <div className="meeting-controls">{stageThimble}</div>
            </div>

            <div className={`meeting-side ${isMeetingSideOpen ? 'mobile-open' : ''}`}>
              <button className="meeting-side-close-btn" aria-label="Close transcript" onClick={() => setIsMeetingSideOpen(false)}>
                ×
              </button>
              <div className="captions" ref={retroScrollRef}>
                {retro.transcript.map((line, i) => (
                  <div key={i} className={`caption-line ${line.speaker === 'You' ? 'speaker-you' : ''}`}>
                    <div className="caption-avatar" style={{ background: speakerColor(line.speaker) }}>
                      {line.speaker[0]}
                    </div>
                    <div className="caption-bubble">
                      <span className="caption-speaker">{line.speaker}</span>
                      <span className="caption-text">{line.text}</span>
                    </div>
                  </div>
                ))}
                {retroSending && !liveCaption && (
                  <div className="caption-line speaker-system">
                    <div className="caption-avatar" style={{ background: speakerColor('Room') }}>
                      R
                    </div>
                    <div className="caption-bubble">
                      <span className="caption-speaker">Room</span>
                      <span className="caption-text">...reacting...</span>
                    </div>
                  </div>
                )}
                {retro.phase === 'resolved' && retro.danaReply && (
                  <div className="caption-line">
                    <div className="caption-avatar" style={{ background: speakerColor('Dana') }}>
                      D
                    </div>
                    <div className="caption-bubble">
                      <span className="caption-speaker">Dana</span>
                      <span className="caption-text">{retro.danaReply}</span>
                    </div>
                  </div>
                )}
              </div>

              {lastRetroVerdict && (
                <div className="decisions-strip">
                  <div className="decisions-label">Last read</div>
                  <div style={{ fontSize: 12 }}>
                    validated without conceding: <strong>{String(lastRetroVerdict.validates_without_conceding)}</strong> ·
                    Δtension <strong>{lastRetroVerdict.room_tension_delta}</strong>
                  </div>
                </div>
              )}

              {retro.phase === 'break' ? (
                <div className="team-composer">
                  <button onClick={resumeRetro} style={{ width: '100%' }}>
                    Resume meeting
                  </button>
                </div>
              ) : retro.phase === 'resolved' ? (
                <div className="team-composer">
                  <input
                    value={danaDraft}
                    onChange={(e) => setDanaDraft(e.target.value)}
                    onKeyDown={handleDanaKeyDown}
                    placeholder={retro.danaReply ? 'Sent to Dana.' : 'Message Dana — summarize your strategy…'}
                    disabled={!sessionId || danaSending || !!retro.danaReply}
                  />
                  <button onClick={sendDanaMessage} disabled={!sessionId || danaSending || !!retro.danaReply || !danaDraft.trim()}>
                    Send
                  </button>
                </div>
              ) : (
                <div className="team-composer">
                  <input
                    value={retroDraft}
                    onChange={(e) => setRetroDraft(e.target.value)}
                    onKeyDown={handleRetroKeyDown}
                    placeholder={
                      retro.phase === 'awaiting_intervene'
                        ? 'Say something to the room…'
                        : retro.phase === 'wrapup'
                          ? 'Wrap up the retro…'
                          : 'Waiting…'
                    }
                    disabled={!sessionId || retroSending || (retro.phase !== 'awaiting_intervene' && retro.phase !== 'wrapup')}
                  />
                  <button
                    onClick={retro.phase === 'wrapup' ? sendRetroWrapup : sendRetroIntervene}
                    disabled={
                      !sessionId ||
                      retroSending ||
                      (retro.phase !== 'awaiting_intervene' && retro.phase !== 'wrapup') ||
                      !retroDraft.trim()
                    }
                  >
                    Send
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>
      ) : view === 'ticket' ? (
        <main className="chat ticket-view">
          <header className="chat-header">
            <span className="dm-name">
              {TICKET.key} <span className="ticket-status">{TICKET.status}</span>
            </span>
          </header>

          <div className="ticket-body">
            <h2 className="ticket-title">{TICKET.title}</h2>
            <div className="ticket-meta">
              <span>
                Reporter <strong>{TICKET.reporter}</strong>
              </span>
              <span>
                Assignee <strong>{TICKET.assignee}</strong>
              </span>
            </div>
            <p className="ticket-description">{TICKET.description}</p>

            <div className="ticket-comments">
              <div className="ticket-comments-label">Comments ({TICKET.comments.length})</div>
              {TICKET.comments.map((c) => {
                const locked = c.requiresNpc && !unlockedNpcs.has(c.requiresNpc)
                return (
                  <div key={c.id} className={`ticket-comment ${locked ? 'locked' : ''}`}>
                    <div className="ticket-comment-avatar">{locked ? '🔒' : c.author[0]}</div>
                    <div className="ticket-comment-body">
                      <div className="ticket-comment-head">
                        <strong>{locked ? '???' : c.author}</strong>
                        <span className="ticket-comment-role">{locked ? 'locked' : c.role}</span>
                      </div>
                      <p>
                        {locked
                          ? `Locked — comment will surface once you understand why ${c.requiresNpc![0].toUpperCase()}${c.requiresNpc!.slice(1)} acted the way they did.`
                          : c.body}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </main>
      ) : view === 'recording' ? (
        <main className="chat audio-call">
          <header className="call-topbar">
            <div className="call-topbar-left">
              <span className="call-title">
                <span className="rec-dot playback-dot" />
                Monday 4:10pm — Q4 Roadmap Review
              </span>
              <span className="call-subtitle">Playback — listen in on how this started</span>
            </div>
            <span className="call-timer">
              {formatCallTime(recordingPosition)} / {formatCallTime(recordingDuration)}
            </span>
          </header>

          <div className="meeting-main" style={{ padding: '20px', flex: '1 1 auto' }}>
            <div className="participant-row">
              {['Dana', 'Marcus', 'Priya', 'Devon'].map((name) => {
                const activeLine = [...RECORDING_SCRIPT].reverse().find((l) => l.t <= recordingPosition)
                const isSpeaking = recordingPlaying && activeLine && activeLine.speaker === name && recordingPosition - activeLine.t < 4
                const color = name === 'Dana' ? '#E9B949' : PARTICIPANT_COLOR[name.toLowerCase() as NpcId] ?? '#5C8676'
                return (
                  <div key={name} className={`participant-tile ${isSpeaking ? 'speaking' : ''}`}>
                    <div className="participant-card">
                      <div className="participant-avatar" style={{ background: color, color: '#17372E' }}>
                        {name[0]}
                      </div>
                      <div className="participant-name">{name}</div>
                      {isSpeaking && <div className="speaking-dot" />}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="captions" ref={recordingScrollRef} style={{ flex: '1 1 auto' }}>
              {RECORDING_SCRIPT.filter((l) => l.t <= recordingPosition).map((l, i) => {
                const isLast = i === RECORDING_SCRIPT.filter((x) => x.t <= recordingPosition).length - 1
                return (
                  <div key={i} className={`caption-line speaker-${l.speaker.toLowerCase()} ${isLast ? 'caption-current' : 'caption-past'}`}>
                    <span className="caption-speaker">{l.speaker}</span>
                    <span className="caption-text">{l.text}</span>
                  </div>
                )
              })}
              {RECORDING_SCRIPT.filter((l) => l.t <= recordingPosition).length === 0 && (
                <div className="recording-empty">Press play to listen in on Monday's call.</div>
              )}
            </div>

            <div className="meeting-controls">
              <button
                className="icon-btn"
                onClick={() => {
                  if (recordingPosition >= recordingDuration) setRecordingPosition(0)
                  setRecordingPlaying((p) => !p)
                }}
                title={recordingPlaying ? 'Pause' : 'Play'}
              >
                {recordingPlaying ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="#F6F1E7"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="#F6F1E7"><path d="M7 4l14 8-14 8V4z" /></svg>
                )}
              </button>
              <input
                className="recording-seek"
                type="range"
                min={0}
                max={recordingDuration}
                value={recordingPosition}
                onChange={(e) => setRecordingPosition(Number(e.target.value))}
                style={{ flex: '1 1 auto', maxWidth: 420 }}
              />
            </div>
          </div>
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
                    background: thread.trustScore >= 65 ? '#5C8676' : thread.trustScore >= 40 ? '#E9B949' : '#F3829A',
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

      {/* Hidden everywhere for now: Thimble sits in the call stage instead. */}
      {SHOW_THIMBLE_COLUMN && isThimbleOpen && <div className="mobile-backdrop thimble-backdrop" onClick={() => setIsThimbleOpen(false)} />}
      {SHOW_THIMBLE_COLUMN && (
      <aside className={`thimble-column ${isThimbleOpen ? 'open' : 'collapsed'}`}>
        {isThimbleOpen ? (
          <>
            <header className="thimble-header">
              <span className={`thimble-avatar dome-${domeMood}`} />
              <span>Thimble</span>
              <button className="thimble-collapse" onClick={() => setIsThimbleOpen(false)}>
                ×
              </button>
            </header>

            {thimbleChat}
          </>
        ) : (
          <button
            className="thimble-collapsed-btn"
            onClick={openThimble}
            title="Thimble"
          >
            <span className={`thimble-avatar dome-${domeMood}`} />
            {hasUnread && <span className="dome-badge" />}
          </button>
        )}
      </aside>
      )}

      {/* While a call is still going and you're elsewhere (DMs, ticket...),
          this bar shows it's live and takes you back. */}
      {view !== 'zoom' && zoom.started && !zoom.resolved ? (
        <button className="return-to-call" onClick={enterZoom}>
          <span className="return-to-call-dot" />
          <span className="return-to-call-name">Team Sync</span>
          <span className="return-to-call-time">{formatCallTime(callSeconds)}</span>
          <span className="return-to-call-action">Return to call</span>
        </button>
      ) : view !== 'retro' && retro.phase !== 'not_started' && retro.phase !== 'resolved' ? (
        <button className="return-to-call" onClick={enterRetro}>
          <span className="return-to-call-dot" />
          <span className="return-to-call-name">Sprint Retro</span>
          {retro.phase === 'break' && <span className="return-to-call-time">on hold</span>}
          <span className="return-to-call-action">Return to call</span>
        </button>
      ) : null}

      {/* The sidebar is hidden in calls, so Dana's DM announces itself here. */}
      {view === 'zoom' && danaDmUnread && !danaToastDismissed && (
        <div className="message-toast" role="status">
          <button
            className="message-toast-body"
            onClick={() => {
              setView('dana')
              setDanaDmUnread(false)
            }}
          >
            <span className="message-toast-avatar" style={{ background: speakerColor('Dana') }}>D</span>
            <span className="message-toast-text">
              <strong>Dana Kwon</strong>
              <span>{DANA_DM[0]}</span>
            </span>
          </button>
          <button className="message-toast-close" aria-label="Dismiss" onClick={() => setDanaToastDismissed(true)}>
            ×
          </button>
        </div>
      )}

      {windCutscene && (
        <div className="wind-cutscene">
          <WindClock from={windCutscene.from} to={windCutscene.to} size={140} />
          <div className="wind-caption">{describeGap(windCutscene.from, windCutscene.to)}</div>
          <div className="wind-subcaption">
            {formatGameClock(windCutscene.from).label} → {formatGameClock(windCutscene.to).label}
          </div>
        </div>
      )}

    </div>
  )
}

function MiniClock({ minutes }: { minutes: number }) {
  const { hourDeg, minDeg } = handAngles(minutes)
  return (
    <svg className="mini-clock" viewBox="0 0 32 32" width="18" height="18">
      <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <line x1="16" y1="16" x2="16" y2="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" transform={`rotate(${hourDeg} 16 16)`} />
      <line x1="16" y1="16" x2="16" y2="5" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.5" strokeLinecap="round" transform={`rotate(${minDeg} 16 16)`} />
    </svg>
  )
}

function WindClock({ from, to, size = 140 }: { from: number; to: number; size?: number }) {
  const start = handAngles(from)
  const diff = to - from
  const deltaHourDeg = (diff / 720) * 360
  const deltaMinDeg = (diff / 60) * 360

  return (
    <div className="wind-clock" style={{ width: size, height: size }}>
      <div className="wind-clock-face">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="wind-tick" style={{ transform: `rotate(${i * 30}deg)` }} />
        ))}
        <div className="wind-hand-pivot" style={{ transform: `rotate(${start.hourDeg}deg)` }}>
          <div
            className="wind-hand wind-hand-hour"
            style={{ '--delta': `${deltaHourDeg}deg` } as React.CSSProperties}
          />
        </div>
        <div className="wind-hand-pivot" style={{ transform: `rotate(${start.minDeg}deg)` }}>
          <div
            className="wind-hand wind-hand-min"
            style={{ '--delta': `${deltaMinDeg}deg` } as React.CSSProperties}
          />
        </div>
      </div>
    </div>
  )
}

export default App
