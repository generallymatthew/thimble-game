import { useEffect, useRef, useState } from 'react'
import './App.css'
import { ThimbleDome, type ThimbleState } from './ThimbleDome'
import { Avatar, PlayerFacePicker, followVoice, primeVoiceAudio, voiceNotPlaying } from './Avatar'
import { TICKET, RECORDING_SCRIPT, CONSTRAINT_TO_NPC, PEOPLE } from './content'

// The game's server. In dev it runs on its own port; in production it serves
// these pages too, so API calls go to the same address. VITE_API_BASE
// overrides either. In dev the server is on the same machine as the page, so
// a phone on the same Wi-Fi (npm run dev -- --host) reaches it at the
// laptop's address instead of its own localhost.
const API_BASE: string =
  import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? `http://${window.location.hostname}:8787` : '')

// The right-hand Thimble column is switched off for now; Thimble is reached
// from the button in the call stage instead.
const SHOW_THIMBLE_COLUMN = false
// The judge's raw read (tension numbers and flags) only shows with ?debug in
// the address, so playtesters never see it.
const SHOW_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')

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

type Stance = 'resistant' | 'warming' | 'on_board'

interface ZoomState {
  started: boolean
  tension: number
  resolved: boolean
  transcript: ZoomLine[]
  room?: { stance: { priya: Stance; marcus: Stance; theo: Stance } }
}

// The start response also carries the background chatter that plays while
// the room waits for the player.
interface ZoomStartResponse extends ZoomState {
  sideChat?: ZoomLine[]
}

interface ZoomInterveneResult {
  verdict: {
    names_structural_cause: boolean
    blames_individual: boolean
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
  marcus: '#7CC4A4',
  priya: '#F3829A',
  devon: '#E8955A',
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
// Thimble's first messages, open in the waiting room: who Thimble is, who
// you are, and what this first meeting is for.
const THIMBLE_INTRO = [
  "Hi, I'm Thimble. Welcome to the team! I'm here to help you navigate meetings while you get up to speed.",
  "This is your first meeting with your new team. You're the new project lead, joining as a peer while Priya, Marcus and Theo review the Q4 roadmap. Get to know them, and if the discussion stalls, step in and help them get unstuck.",
  "Your manager, Dana, will be in the meeting too, but only as an observer. Be ready to update her afterwards with your thoughts on how it went.",
  "If anything comes up that you want to think through, just ask me. Only you can see what we say here.",
]

const DANA_DM = [
  "hey, sorry to drop off. that's the tension I wanted you to see. Priya wants dates, Marcus won't turn points into days, and Theo's gone quiet.",
  "you're the project lead now, so I need you to step in and help the team work through this. message me once the meeting's over and let me know how it got resolved.",
]

// Dana's first message if you leave the call before she does: she never
// dropped off, so she doesn't apologise for it.
const DANA_DM_YOU_LEFT_FIRST = [
  "hey, saw you left the call before the team wrapped up. how do you think it went? let me know where things stand on points and dates.",
]

// The mission on the home screen. During the call the People panel shows
// which goal you're on; a goal is behind you once:
// - intro: you send your intro (Thimble's suggestion, edited or not).
// - step_in: your first message to the room after Dana leaves.
// - agree: the judge marks the team as agreed (zoom.resolved).
// - dana: Dana has the picture, or you've sent her three messages.
// At the end, the server grades how well you did each one (see
// server/src/prompts/missionDebrief.ts) and the Game complete card shows it.
const MISSION_GOALS = [
  { id: 'intro', label: 'Introduce yourself to the team' },
  { id: 'step_in', label: 'Step in when the room goes quiet' },
  { id: 'agree', label: 'Help the team agree on a way forward' },
  { id: 'dana', label: 'Tell Dana how it went' },
] as const
type MissionGoalId = (typeof MISSION_GOALS)[number]['id']
type MissionProgress = Record<MissionGoalId, boolean>
type MissionLevel = 'not_done' | 'getting_there' | 'solid' | 'strong'
type MissionDebrief = Record<MissionGoalId, { level: MissionLevel; reason: string }>

const MISSION_LEVEL_LABEL: Record<MissionLevel, string> = {
  not_done: 'Not yet',
  getting_there: 'Getting there',
  solid: 'Solid',
  strong: 'Strong',
}

const DANA_UPDATE_MAX_MESSAGES = 3

// The real Thimble app this game emulates, linked from the Game complete card.
// STATUS.md plans talk.withthimble.com and manage.withthimble.com for the app;
// switch to one of those once it's live.
const THIMBLE_APP_URL = 'https://withthimble.com'

// The four goals. With progress, the goal you're on is marked and the ones
// behind you are muted: no grades until the end.
function MissionList({ progress, className }: { progress?: MissionProgress; className: string }) {
  const current = progress ? MISSION_GOALS.find((g) => !progress[g.id])?.id : undefined
  return (
    <ul className={className}>
      {MISSION_GOALS.map((goal) => {
        const state = !progress ? undefined : goal.id === current ? 'current' : progress[goal.id] ? 'behind' : undefined
        return (
          <li key={goal.id} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            {state === 'current' && <span className="sr-only">Now: </span>}
            {goal.label}
          </li>
        )
      })}
    </ul>
  )
}

// The end-of-game debrief: each goal with how well you did it, and why.
function MissionDebriefList({ debrief }: { debrief: MissionDebrief }) {
  return (
    <ul className="mission-debrief">
      {MISSION_GOALS.map((goal) => {
        const graded = debrief[goal.id]
        if (!graded) return null
        const { level, reason } = graded
        return (
          <li key={goal.id}>
            <div className="mission-debrief-head">
              <strong>{goal.label}</strong>
              <span className={`mission-level level-${level}`}>{MISSION_LEVEL_LABEL[level]}</span>
            </div>
            {reason && <p>{reason}</p>}
          </li>
        )
      })}
    </ul>
  )
}

// Job title for a first name as it appears in the call ("Dana" -> "Product Lead").
function roleOf(name: string) {
  return PEOPLE.find((p) => p.name.split(' ')[0] === name)?.title ?? ''
}

function speakerColor(name: string) {
  const key = name.toLowerCase()
  if (key === 'you') return '#F6F1E7'
  if (key === 'dana') return '#E9B949'
  if (key === 'system' || key === 'room') return '#5C8676'
  if (key === 'thimble') return '#A3CFE0'
  if (key === 'theo') return PARTICIPANT_COLOR.devon // display name differs from the id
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
  return speaker !== 'You' && speaker !== 'System' && speaker !== 'Thimble' && !/^\[.*\]$/.test(text.trim())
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
// Quiet after you join the call, before Priya speaks.
const JOIN_SETTLE_MS = 3500

function readingTime(text: string) {
  return Math.min(9000, Math.max(1800, text.length * 55))
}

// Captions are speech. Anything in [brackets] or *asterisks* is an action,
// not words, so it renders as a quiet italic cue instead of dialogue. An
// unclosed cue (mid-roll) is italic up to the end.
function renderSpeech(text: string) {
  const parts: React.ReactNode[] = []
  const re = /\[([^\]]*)\]?|\*([^*]*)\*?/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const cue = (m[1] ?? m[2] ?? '').trim()
    if (cue) parts.push(<em key={m.index} className="speech-action">{cue}</em>)
    last = re.lastIndex
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

// Live caption text that rolls in word by word, the way call captions follow
// the speaker. Every word is showing by about three quarters of the line's
// reading time, so the end isn't cut off when the voice finishes early.
function RollingCaption({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean)
  const [shown, setShown] = useState(1)
  useEffect(() => {
    setShown(1)
    const step = (readingTime(text) * 0.75) / Math.max(1, words.length)
    const timer = window.setInterval(() => {
      setShown((n) => {
        if (n >= words.length) {
          window.clearInterval(timer)
          return n
        }
        return n + 1
      })
    }, step)
    return () => window.clearInterval(timer)
  }, [text, words.length])
  return <>{renderSpeech(words.slice(0, shown).join(' '))}</>
}

async function speakLine(speaker: string, text: string): Promise<void> {
  voiceNotPlaying()
  if (voicesMuted || !isSpoken(speaker, text)) {
    await sleep(readingTime(text))
    return
  }
  const url = await fetchLineAudio(speaker, text)
  if (!url || voicesMuted) {
    await sleep(readingTime(text))
    return
  }
  return new Promise((resolve) => {
    const audio = new Audio(url)
    currentAudio = audio
    followVoice(audio)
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

  // Open from the start so the intro is the first thing you read in the waiting room.
  const [isThimbleOpen, setIsThimbleOpen] = useState(true)
  const [domeMood, setDomeMood] = useState<'calm' | 'attentive' | 'alert_tension'>('calm')
  const [hasUnread, setHasUnread] = useState(false)
  const [thimbleMessages, setThimbleMessages] = useState<ThimbleMessage[]>([])
  const [thimbleDraft, setThimbleDraft] = useState('')
  const thimbleMessagesRef = useRef<ThimbleMessage[]>([])
  thimbleMessagesRef.current = thimbleMessages
  // Starts true: Thimble "types" its welcome in, one message at a time.
  const [thimbleTyping, setThimbleTyping] = useState(true)
  // Thimble "talks" for a moment each time one of its messages lands.
  const [thimbleTalking, setThimbleTalking] = useState(false)
  useEffect(() => {
    if (thimbleMessages[thimbleMessages.length - 1]?.role !== 'thimble') return
    setThimbleTalking(true)
    const timer = window.setTimeout(() => setThimbleTalking(false), 2600)
    return () => window.clearTimeout(timer)
  }, [thimbleMessages])
  // Phones get a smaller Thimble button.
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 768px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const onChange = () => setIsNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  // Thimble's latest unread message, shown as a bubble peeking out of its button.
  const [thimblePeek, setThimblePeek] = useState<string | null>(null)
  // The intro Thimble suggests when it's your turn in the call's round of
  // intros. The call waits until you send it.
  const [introSuggestion, setIntroSuggestion] = useState<string | null>(null)
  // Why the game couldn't start a session: too many visits, or no server.
  const [sessionError, setSessionError] = useState<'busy' | 'offline' | null>(null)
  const introResolveRef = useRef<(() => void) | null>(null)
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
  // Marcus and Theo's side chat: playing until the player speaks.
  const sideChatPlayingRef = useRef(false)
  const sideChatStopRef = useRef(false)
  const retroStartedRef = useRef(false)
  const [isMicOpen, setIsMicOpen] = useState(false)
  // The scripted opening (intros and the argument) has finished, so the
  // player can speak to the room.
  const [openingDone, setOpeningDone] = useState(false)
  // How many of the opening's lines have been said, so Thimble only knows what
  // you've heard.
  const heardLinesRef = useRef(0)
  // Where each person stood after the last turn, for Thimble's quiet nudges.
  const stanceRef = useRef<Record<string, Stance>>({ priya: 'resistant', marcus: 'resistant', theo: 'resistant' })
  const heatNudgedRef = useRef(false)
  const [handRaised, setHandRaised] = useState(false)
  // The call's right-hand panel: one view at a time. 'dm' shows panelDm.
  const [panelTab, setPanelTab] = useState<'people' | 'chat' | 'transcript' | 'dm'>('people')
  const [panelDm, setPanelDm] = useState<NpcId | 'dana' | null>(null)
  const [overlayPersonId, setOverlayPersonId] = useState<string | null>(null)
  const [isTicketOverlayOpen, setIsTicketOverlayOpen] = useState(false)
  const zoomScrollRef = useRef<HTMLDivElement>(null)

  const [gameMinutes, setGameMinutes] = useState(MEETING_MINUTES)
  const [clockTick, setClockTick] = useState(0)
  const [windCutscene, setWindCutscene] = useState<{ from: number; to: number } | null>(null)

  const [unlockedNpcs, setUnlockedNpcs] = useState<Set<NpcId>>(new Set())
  // Team Sync opens on a waiting room; the call starts only once you join.
  const [hasJoinedZoom, setHasJoinedZoom] = useState(false)
  // The home screen explains the game; Start game goes to the waiting room.
  const [hasStarted, setHasStarted] = useState(false)
  const hasJoinedZoomRef = useRef(false)
  const [danaInCall, setDanaInCall] = useState(true)
  // After you leave the call, you message Dana with an update. She replies
  // until she has the picture (satisfied), which ends the game.
  const [meetingOver, setMeetingOver] = useState(false)
  // While Marcus and Theo drift into their side chat, Thimble takes over the
  // stage to talk with you about how the meeting is going.
  const [thimbleTakeover, setThimbleTakeover] = useState(false)
  // Where the takeover's conversation starts in Thimble's history, so the
  // stage shows only the new conversation.
  const [takeoverFrom, setTakeoverFrom] = useState(0)
  const leftCallRef = useRef(false)
  const [danaThread, setDanaThread] = useState<{ role: 'you' | 'dana'; text: string }[]>([])
  const [danaUpdateDraft, setDanaUpdateDraft] = useState('')
  const [danaUpdateSending, setDanaUpdateSending] = useState(false)
  const [danaSatisfied, setDanaSatisfied] = useState(false)
  const danaScrollRef = useRef<HTMLDivElement>(null)
  const [danaDmArrived, setDanaDmArrived] = useState(false)
  const [danaDmUnread, setDanaDmUnread] = useState(false)
  // Mission progress that no other state already records.
  const [introSent, setIntroSent] = useState(false)
  // Thimble's suggested intro, which you can edit before sending.
  const [introDraft, setIntroDraft] = useState('')
  const introSaidRef = useRef<string | null>(null)
  const [debrief, setDebrief] = useState<MissionDebrief | null>(null)
  const [debriefStatus, setDebriefStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [steppedIn, setSteppedIn] = useState(false)
  const danaLeftRef = useRef(false)
  // Whether Dana dropped off the call before you left it. Her first message
  // depends on it.
  const [danaLeftFirst, setDanaLeftFirst] = useState(false)
  const danaOpening = danaLeftFirst ? DANA_DM : DANA_DM_YOU_LEFT_FIRST

  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isMeetingSideOpen, setIsMeetingSideOpen] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(!voicesMuted)

  const [recordingPlaying, setRecordingPlaying] = useState(false)
  const [recordingPosition, setRecordingPosition] = useState(0)
  const recordingDuration = RECORDING_SCRIPT[RECORDING_SCRIPT.length - 1].t + 6
  const recordingScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/session`, { method: 'POST' })
      .then((r) => {
        if (r.status === 429) setSessionError('busy')
        if (!r.ok) throw new Error(`session ${r.status}`)
        return r.json()
      })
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
        setSessionError((e) => e ?? 'offline')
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

  // Play Thimble's welcome in one message after another, with a typing
  // indicator before each, so it reads like Thimble is talking to you.
  useEffect(() => {
    if (!hasStarted) return
    const timers: number[] = []
    let at = 400
    THIMBLE_INTRO.forEach((text, i) => {
      at += Math.min(1600, Math.max(700, 400 + text.length * 10))
      timers.push(window.setTimeout(() => {
        setThimbleMessages((m) => [...m, { role: 'thimble', text }])
        setThimbleTyping(i < THIMBLE_INTRO.length - 1)
      }, at))
      at += 350
    })
    return () => timers.forEach(clearTimeout)
  }, [hasStarted])

  // Once the team lands somewhere, Thimble points you to the next step.
  useEffect(() => {
    if (zoom.resolved && !leftCallRef.current) {
      thimbleSays("Nice work. The team has a way forward. Leave the call when you're ready, then update Dana.")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom.resolved])

  // Game complete: fetch the graded debrief once.
  useEffect(() => {
    if (!danaSatisfied || !sessionId || debrief || debriefStatus !== 'idle') return
    setDebriefStatus('loading')
    fetch(`${API_BASE}/api/zoom/${sessionId}/debrief`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: zoom.transcript }),
    })
      .then((r) => {
        if (!r.ok) throw new Error(`debrief ${r.status}`)
        return r.json()
      })
      .then((data: { debrief: MissionDebrief }) => {
        setDebrief(data.debrief)
        setDebriefStatus('idle')
      })
      .catch(() => setDebriefStatus('error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [danaSatisfied, sessionId])

  useEffect(() => {
    danaScrollRef.current?.scrollTo({ top: danaScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [danaThread, danaUpdateSending, panelDm])

  useEffect(() => {
    thimbleScrollRef.current?.scrollTo({ top: thimbleScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [thimbleMessages, thimbleTyping, isThimbleOpen])

  useEffect(() => {
    zoomScrollRef.current?.scrollTo({ top: zoomScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [zoom, view, panelTab])

  useEffect(() => {
    retroScrollRef.current?.scrollTo({ top: retroScrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [retro, view])

  useEffect(() => {
    if (retroThimbleFired) return
    const trigger = retro.transcript.find((l) => l.thimbleTrigger)
    if (!trigger) return
    setDomeMood('alert_tension')
    thimbleSays("Hey, I think you need to step in. These two are the tech leads, they need to land somewhere.")
    setRetroThimbleFired(true)
  }, [retro.transcript, retroThimbleFired])

  // The call keeps running (and its clock ticking) while you're in DMs.
  // It stops the moment you leave.
  useEffect(() => {
    if (!zoom.started || meetingOver) return
    const t = setInterval(() => setCallSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [zoom.started, meetingOver])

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
    lines: ZoomLine[],
    append: (line: ZoomLine) => void,
  ) {
    try {
      for (const line of lines) {
        if (leftCallRef.current) break
        // Your turn to introduce yourself: Thimble offers a line and the call
        // waits for you to send it, then shows it as your caption.
        if (line.event === 'your_intro') {
          await new Promise<void>((resolve) => {
            introResolveRef.current = resolve
            setIntroSuggestion(line.text)
            setIntroDraft(line.text)
            thimbleSays("It's your turn to introduce yourself. Here's an intro you could use. Change it to sound like you, then Send to the call and the team hears it.")
            openThimble()
          })
          // Leaving the call also releases this wait: don't speak the intro then.
          if (leftCallRef.current) break
          heardLinesRef.current += 1
          const said = { ...line, text: introSaidRef.current ?? line.text }
          setLiveCaption(said)
          await sleep(readingTime(said.text))
          setLiveCaption(null)
          append(said)
          continue
        }
        // Thimble is private to the player: its lines skip the call entirely.
        if (line.speaker === 'Thimble') {
          if (line.event === 'thimble_takeover') {
            setIsThimbleOpen(false)
            setTakeoverFrom(thimbleMessagesRef.current.length)
            setThimbleTakeover(true)
          }
          // A typing beat before each line, so Thimble reads like it's talking.
          setThimbleTyping(true)
          await sleep(1100)
          setThimbleTyping(false)
          thimbleSays(line.text)
          continue
        }
        heardLinesRef.current += 1
        setLiveCaption(line)
        await speakLine(line.speaker, line.text)
        setLiveCaption(null)
        if (leftCallRef.current) break
        append(line)
      }
    } finally {
      setLiveCaption(null)
    }
  }

  function endTakeover() {
    setThimbleTakeover(false)
    setThimblePeek(null)
    setHasUnread(false)
  }

  // From the takeover straight to talking: unmute and open the Transcript.
  function speakToRoom() {
    endTakeover()
    setPanelTab('transcript')
    setIsMicOpen(true)
  }

  // Leaving ends the meeting for you. Dana's thread opens so you can update her.
  function leaveCall() {
    if (leftCallRef.current) return
    leftCallRef.current = true
    stopSideChat()
    endTakeover()
    stopSpeech()
    introResolveRef.current?.()
    introResolveRef.current = null
    setIntroSuggestion(null)
    setLiveCaption(null)
    setSpeakingName(null)
    setMeetingOver(true)
    setDanaInCall(false)
    setDanaDmArrived(true)
    openPanelDm('dana')
    thimbleSays(
      "The meeting's over. Dana asked for an update, so message her and tell her how it went. Say what the team agreed on, or what's still open.",
    )
  }

  async function sendDanaUpdate() {
    const text = danaUpdateDraft.trim()
    if (!text || !sessionId || danaUpdateSending || danaSatisfied) return
    setDanaUpdateDraft('')
    setDanaUpdateSending(true)
    setDanaThread((t) => [...t, { role: 'you', text }])
    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/dana-update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, transcript: zoom.transcript, youLeftFirst: !danaLeftRef.current }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data: { reply: string; satisfied: boolean } = await res.json()
      // A short pause so Dana seems to be typing, not answering instantly.
      await sleep(900)
      setDanaThread((t) => [...t, { role: 'dana', text: data.reply }])
      if (data.satisfied) setDanaSatisfied(true)
    } catch {
      setDanaThread((t) => [...t, { role: 'dana', text: "sorry, my connection dropped. can you send that again?" }])
    } finally {
      setDanaUpdateSending(false)
    }
  }

  function appendZoomLine(line: ZoomLine) {
    setZoom((z) => ({ ...z, transcript: [...z.transcript, line] }))
    if (line.event === 'dana_left') {
      danaLeftRef.current = true
      setDanaLeftFirst(true)
      setDanaInCall(false)
      setDanaDmArrived(true)
      setDanaDmUnread(true)
    }
  }

  // Thimble's chat stays as it was when you join, so a welcome you're still
  // reading isn't snatched away. Close it whenever you like.
  function joinZoom() {
    hasJoinedZoomRef.current = true
    setHasJoinedZoom(true)
  }

  function toggleVoices() {
    voicesMuted = voiceEnabled
    if (voiceEnabled) stopSpeech()
    else primeVoiceAudio()
    setVoiceEnabled((v) => !v)
  }

  async function beginZoomSession() {
    setView('zoom')
    if (!hasJoinedZoomRef.current) return
    if (!sessionId || zoom.started || zoomStartedRef.current) return
    zoomStartedRef.current = true
    try {
      const res = await fetch(`${API_BASE}/api/zoom/${sessionId}/start`, { method: 'POST' })
      const { sideChat = [], ...data }: ZoomStartResponse = await res.json()
      const fullTranscript = data.transcript
      setZoom({ ...data, transcript: [] })
      preloadLines([...fullTranscript, ...sideChat])
      // You're the last to join: a few seconds of quiet while everyone
      // notices you've arrived, then Priya starts.
      await sleep(JOIN_SETTLE_MS)
      await playCallLines(fullTranscript, appendZoomLine)
      setSpeakingName(null)
      setOpeningDone(true)
      await playSideChat(sideChat)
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

  // Plays the side chat line by line, stopping as soon as the player speaks.
  // After a stop it leaves the caption alone: the room's reply owns it then.
  async function playSideChat(lines: ZoomLine[]) {
    if (!lines.length || sideChatStopRef.current) return
    sideChatPlayingRef.current = true
    try {
      // A beat of silence after Thimble speaks, then straight through.
      await sleep(1500)
      for (const line of lines) {
        if (sideChatStopRef.current) return
        setLiveCaption(line)
        await speakLine(line.speaker, line.text)
        if (sideChatStopRef.current) return
        setLiveCaption(null)
        appendZoomLine(line)
      }
    } finally {
      sideChatPlayingRef.current = false
    }
  }

  function stopSideChat() {
    sideChatStopRef.current = true
    if (!sideChatPlayingRef.current) return
    stopSpeech()
    setLiveCaption(null)
  }

  async function sendZoomIntervene() {
    const text = zoomDraft.trim()
    if (!text || !sessionId || zoomSending || zoom.resolved) return

    stopSideChat()
    endTakeover()
    setIsMicOpen(true)
    if (danaLeftRef.current) setSteppedIn(true)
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
      // The client's transcript differs from the server's (Thimble lines go to
      // Thimble, side chat isn't judged), so take what follows your message.
      const server = data.zoom.transcript
      let mine = server.length - 1
      while (mine >= 0 && !(server[mine].speaker === 'You' && server[mine].text === text)) mine--
      const newLines = server.slice(mine + 1)
      preloadLines(newLines)
      await playCallLines(newLines, appendZoomLine)
      setSpeakingName(null)
      setZoom((z) => ({ ...z, tension: data.zoom.tension, resolved: data.zoom.resolved, room: data.zoom.room }))
      setLastVerdict(data.verdict)
      if (!data.zoom.resolved) nudgeOnRoomShift(data)
    } catch (err) {
      setZoom((z) => ({ ...z, transcript: [...z.transcript, { speaker: 'System', text: `[error: ${String(err)}]` }] }))
    } finally {
      setZoomSending(false)
    }
  }

  // Quiet, in-world feedback when a line lands (or doesn't): Thimble notices
  // who has come round, or that the temperature went up. No numbers.
  function nudgeOnRoomShift(data: ZoomInterveneResult) {
    const stance = data.zoom.room?.stance
    if (stance) {
      const names: Record<string, string> = { priya: 'Priya', marcus: 'Marcus', theo: 'Theo' }
      const cameRound = Object.keys(names).filter((k) => stance[k as keyof typeof stance] === 'on_board' && stanceRef.current[k] !== 'on_board')
      stanceRef.current = { ...stance }
      if (cameRound.length) {
        const who = cameRound.map((k) => names[k]).join(' and ')
        thimbleSays(`${who} ${cameRound.length > 1 ? 'sound' : 'sounds'} on board now.`)
        return
      }
    }
    if (data.verdict.room_tension_delta >= 10 && !heatNudgedRef.current) {
      heatNudgedRef.current = true
      thimbleSays('That raised the temperature a little. How might it have sounded to each of them?')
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
        body: JSON.stringify({ message: text, heardLines: heardLinesRef.current }),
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
          thimbleSays(turn.thimble.nudge_message)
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
        body: JSON.stringify({ message: text, heardLines: heardLinesRef.current }),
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
      {thimbleMessages.length === 0 && !thimbleTyping && (
        <div className="thimble-empty">
          Private sounding board — nobody in the workspace can see this. Ask if you're stuck.
        </div>
      )}
      {(thimbleTakeover ? thimbleMessages.slice(takeoverFrom) : thimbleMessages).map((m, i) => (
        <div key={i} className={`thimble-message ${m.role}`}>
          {m.text}
        </div>
      ))}
      {thimbleTyping && (
        <div className="thimble-message thimble thimble-typing" aria-label="Thimble is typing">
          <span /><span /><span />
        </div>
      )}
      {introSuggestion && (
        <div className="thimble-suggestion">
          <label className="thimble-suggestion-label" htmlFor="intro-draft">
            Suggested intro · edit it if you like · the whole team will hear this
          </label>
          <textarea
            id="intro-draft"
            value={introDraft}
            onChange={(e) => setIntroDraft(e.target.value)}
            rows={4}
            maxLength={600}
          />
          <button onClick={sendIntro} disabled={!introDraft.trim()}>Send to the call</button>
        </div>
      )}
    </div>

    <div className="composer ask-thimble">
      <input
        value={thimbleDraft}
        onChange={(e) => setThimbleDraft(e.target.value)}
        onKeyDown={handleThimbleKeyDown}
        placeholder="Ask Thimble privately…"
        aria-label="Private message to Thimble"
        disabled={thimbleTyping}
      />
      <button
        className="thimble-ask-btn"
        aria-label="Ask Thimble"
        title="Ask Thimble"
        onClick={sendThimbleMessage}
        disabled={thimbleTyping || !thimbleDraft.trim()}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      </button>
    </div>
    </>
  )

  // Opens a private thread inside the call's right-hand panel.
  function openPanelDm(who: NpcId | 'dana') {
    setPanelDm(who)
    setPanelTab('dm')
    if (who === 'dana') setDanaDmUnread(false)
    else setActiveNpc(who)
  }

  function sendIntro() {
    const text = introDraft.trim() || introSuggestion
    if (!text) return
    introSaidRef.current = text
    // The server keeps your words for the judge and the debrief.
    if (sessionId) {
      fetch(`${API_BASE}/api/zoom/${sessionId}/intro`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      }).catch(() => {})
    }
    setIntroSent(true)
    setIntroSuggestion(null)
    setIsThimbleOpen(false)
    introResolveRef.current?.()
    introResolveRef.current = null
  }

  function dmName(who: NpcId | 'dana') {
    return who === 'dana' ? 'Dana' : (threads?.[who].displayName ?? who)
  }

  function dmLastLine(who: NpcId | 'dana') {
    if (who === 'dana') {
      const last = danaThread[danaThread.length - 1]
      return last ? `${last.role === 'you' ? 'You: ' : ''}${last.text}` : danaOpening[danaOpening.length - 1]
    }
    const messages = threads?.[who].messages ?? []
    const last = messages[messages.length - 1]
    return last ? `${last.role === 'user' ? 'You: ' : ''}${last.text}` : 'No messages yet'
  }

  // Closes the private thread entirely, back to the participant list.
  function closePanelDm() {
    setPanelDm(null)
    setPanelTab('people')
  }

  function openThimble() {
    setIsThimbleOpen(true)
    setHasUnread(false)
    setThimblePeek(null)
  }

  // Thimble has something to say: add it to the chat and peek it out of the
  // button. The bubble only shows while the chat is closed.
  function thimbleSays(text: string) {
    setThimbleMessages((m) => [...m, { role: 'thimble', text }])
    setThimblePeek(text)
    setHasUnread(true)
  }

  // In calls, Thimble's button sits at the right end of the call controls.
  // Opening it puts the chat beside the stage, same height, and the stage
  // narrows to make room.
  const thimblePanel = isThimbleOpen && !thimbleTakeover && (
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

  // Thinking while it writes, talking as a message lands, listening while
  // anyone in the call speaks, otherwise idle.
  const thimbleState: ThimbleState = thimbleTyping
    ? 'thinking'
    : thimbleTalking
      ? 'talking'
      : speakingName
        ? 'listening'
        : 'idle'

  const stageThimble = (
    <>
    {thimblePeek && !isThimbleOpen && (
      <div className="thimble-peek" role="status">
        <button className="thimble-peek-body" onClick={openThimble} aria-label="Open Thimble chat">
          <span className="thimble-peek-name">Thimble</span>
          <span className="thimble-peek-text">{thimblePeek}</span>
        </button>
        <button className="thimble-peek-close" aria-label="Dismiss" onClick={() => setThimblePeek(null)}>
          ×
        </button>
      </div>
    )}
    <button
      className={`stage-thimble-btn ${isThimbleOpen ? 'open' : ''}`}
      aria-label={isThimbleOpen ? 'Close Thimble' : 'Ask Thimble'}
      aria-expanded={isThimbleOpen}
      title="Ask Thimble"
      onClick={() => (isThimbleOpen ? setIsThimbleOpen(false) : openThimble())}
    >
      <ThimbleDome state={thimbleState} size={isNarrow ? (hasJoinedZoom ? 46 : 56) : hasJoinedZoom ? 64 : 56} />
      {hasUnread && !isThimbleOpen && <span className="dome-badge" />}
    </button>
    </>
  )

  const canSpeak = openingDone && !!sessionId && !zoom.resolved && !meetingOver
  // Speaking to the room is always on screen in the call's side panel, so a
  // first-time player never has to find it. Typing unmutes you.
  const missionProgress: MissionProgress = {
    intro: introSent,
    step_in: steppedIn,
    agree: zoom.resolved,
    dana: danaSatisfied || danaThread.filter((m) => m.role === 'you').length >= DANA_UPDATE_MAX_MESSAGES,
  }

  const roomComposer = (
    <div className="team-composer room-composer">
      <input
        value={zoomDraft}
        onChange={(e) => setZoomDraft(e.target.value)}
        onKeyDown={handleZoomKeyDown}
        onFocus={() => canSpeak && setIsMicOpen(true)}
        aria-label="Speak to the room"
        placeholder={
          meetingOver
            ? 'You left the call.'
            : zoom.resolved
              ? 'Call resolved.'
              : !openingDone
                ? 'Listen in for now. You can speak once the discussion opens up.'
                : isMicOpen
                  ? 'Say something to the room…'
                  : 'Unmute to speak, or just type here…'
        }
        disabled={!canSpeak || zoomSending}
      />
      <button onClick={sendZoomIntervene} disabled={!canSpeak || zoomSending || !zoomDraft.trim()}>
        Send to the call
      </button>
    </div>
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
        <div className="workspace-name">Q4 Roadmap</div>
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
          <div className={`channel ${(view as string) === 'zoom' ? 'active' : ''}`} onClick={enterZoom}>
            🎥 Team Sync
          </div>
          <div className={`channel ${(view as string) === 'retro' ? 'active' : ''}`} onClick={enterRetro}>
            🔄 Sprint Retro
          </div>
        </div>
        <div className="channel-list">
          <div className="channel-label">Investigation</div>
          <div className={`channel ${view === 'ticket' ? 'active' : ''}`} onClick={() => setView('ticket')}>
            📋 {TICKET.key}
          </div>
          <div className={`channel ${view === 'recording' ? 'active' : ''}`} onClick={() => setView('recording')}>
            📼 Last sprint review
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
      ) : view === 'zoom' && !hasStarted ? (
        <main className="home">
          <div className="home-glow" aria-hidden="true" />
          <div className="home-card">
            <div className="home-brand">
              <span className="home-brand-top">Game with</span>
              <img src="/thimble-wordmark-white.svg" alt="Thimble" className="home-wordmark" />
            </div>

            <div className="home-hero">
              <span className="thimble-avatar dome-calm home-mascot" aria-hidden="true" />
              <div>
                <div className="home-level">Level 1 · Your first meeting</div>
                <h1 className="home-title">Get your new team through a tense meeting</h1>
              </div>
            </div>

            <p className="home-lede">
              You're the new project lead, sitting in on the team's Q4 roadmap review to get to know them. The
              team can't agree on whether story points mean days, your manager drops off the call, and the
              room goes quiet. When it stalls, it's up to you to help them get unstuck.
            </p>

            <section className="home-panel">
              <div className="home-label">Your mission</div>
              <MissionList className="home-objectives" />
            </section>

            <section className="home-panel">
              <div className="home-label">The team</div>
              <div className="home-cast">
                {['Priya', 'Marcus', 'Theo', 'Dana'].map((name) => (
                  <div key={name} className="home-cast-card">
                    <span className="home-cast-av" style={{ background: speakerColor(name) }}><Avatar name={name} bg={speakerColor(name)} /></span>
                    <strong>{name}</strong>
                    <span>{roleOf(name)}</span>
                  </div>
                ))}
                <div className="home-cast-card ally">
                  <span className="home-cast-av thimble"><span className="thimble-avatar dome-calm" /></span>
                  <strong>Thimble</strong>
                  <span>Your AI sidekick. Only you can see it.</span>
                </div>
              </div>
            </section>

            <button className="home-start-btn" onClick={() => setHasStarted(true)}>
              Start game
            </button>
            <p className="home-note">A hands-on demo of Thimble, the AI meeting assistant. No sign-up needed.</p>
          </div>
        </main>
      ) : view === 'zoom' && !hasJoinedZoom ? (
        <main className="waiting-room">
          <div className="waiting-card">
            <div className="waiting-main">
            <div className="waiting-preview">
              <div className="waiting-self-avatar"><Avatar name="You" bg={speakerColor('You')} /></div>
              <div className="waiting-self-label">How you look in the call (optional)</div>
              <PlayerFacePicker />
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
                  <SpeakerIcon on={voiceEnabled} />
                </button>
              </div>
            </div>

            <div className="waiting-info">
              <div className="waiting-eyebrow">Ready to join?</div>
              <h1 className="waiting-title">Team Sync: Q4 Roadmap Review</h1>
              <div className="waiting-agenda">Agenda: review the Q4 roadmap</div>

              <div className="waiting-attendees">
                <div className="waiting-avatars">
                  {['Dana', 'Priya', 'Marcus', 'Theo'].map((name) => (
                    <span key={name} className="waiting-avatar" style={{ background: speakerColor(name) }} title={name}>
                      <Avatar name={name} bg={speakerColor(name)} />
                    </span>
                  ))}
                  <span className="waiting-avatar thimble" title="Thimble, AI meeting assistant">
                    <span className={`thimble-avatar dome-${domeMood}`} />
                  </span>
                </div>
                <span>Dana, Priya, Marcus and Theo are in the call, with Thimble, your AI meeting assistant</span>
              </div>

              <div className="waiting-status">
                Mic {isMicOpen ? 'on' : 'off'} · Voices {voiceEnabled ? 'on' : 'off'}, captions always on
              </div>

              <button className="waiting-join-btn" onClick={joinZoom} disabled={!sessionId}>
                {sessionId
                  ? 'Join meeting'
                  : sessionError === 'busy'
                    ? 'Too many visits right now. Try again in a few minutes.'
                    : sessionError === 'offline'
                      ? "Can't reach the game right now. Try again later."
                      : 'Connecting…'}
              </button>
            </div>
            </div>

            {/* Thimble's welcome gets the right-hand column on desktop. On
                mobile it floats over the meeting info instead. */}
            <aside className="waiting-thimble">
              {thimblePanel}
              {stageThimble}
            </aside>
          </div>
        </main>
      ) : view === 'dana' ? (
        <main className="chat">
          <header className="chat-header">
            <span className="dm-name">Dana Kwon</span>
          </header>
          <div className="messages">
            {danaOpening.map((text, i) => (
              <div key={i} className="message marcus">
                <div className="avatar" style={{ background: speakerColor('Dana'), color: '#17372E' }}><Avatar name="Dana" bg={speakerColor('Dana')} /></div>
                <div className="bubble">{text}</div>
              </div>
            ))}
          </div>
          <div className="dm-readonly-note">Dana is in another meeting. You can't reply here yet.</div>
        </main>
      ) : view === 'zoom' ? (
        <main className="chat audio-call call2">
          {/* Top bar, split to match the columns below: call controls over the
              stage, panel tabs over the right-hand panel. */}
          <header className="call2-bar">
            <div className="call2-bar-left">
              <div className="call2-title">
                <strong>
                  <span className="rec-dot" />
                  Team Sync: Q4 Roadmap Review
                </strong>
                <span>Agenda: review the Q4 roadmap</span>
              </div>
              <span className="call-timer">{zoom.started ? formatCallTime(callSeconds) : '0:00'}</span>
              <div className="call2-ctl">
                <button className={`call2-bar-btn ${handRaised ? 'on' : ''}`} aria-pressed={handRaised} onClick={() => setHandRaised((h) => !h)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11.5V6a1.5 1.5 0 0 1 3 0v8M8 11.5 6.5 10a1.6 1.6 0 0 0-2.3 2.2L8 17a5 5 0 0 0 4 2h2a5 5 0 0 0 5-5v-3" />
                  </svg>
                  Raise
                </button>
                <button
                  className="call2-bar-btn"
                  aria-label={voiceEnabled ? 'Mute voices' : 'Unmute voices'}
                  onClick={toggleVoices}
                >
                  <SpeakerIcon on={voiceEnabled} />
                  Voices
                </button>
                <button
                  className={`call2-bar-btn ${isMicOpen ? 'on' : ''}`}
                  aria-label={isMicOpen ? 'Mute mic' : 'Unmute mic'}
                  disabled={zoom.resolved}
                  onClick={() => {
                    // Speaking happens in the Transcript panel, so unmuting opens it.
                    if (!isMicOpen) setPanelTab('transcript')
                    setIsMicOpen((o) => !o)
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
                  Mic
                </button>
                <button className="call2-leave" onClick={leaveCall} disabled={meetingOver}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <path d="M4 12.5c1.8-4 4.8-6 8-6s6.2 2 8 6" />
                    <path d="M2 2l20 20" />
                  </svg>
                  Leave
                </button>
              </div>
            </div>
            <div className="call2-bar-right" role="tablist" aria-label="Call panel">
              <button
                role="tab"
                aria-selected={panelTab === 'people' || panelTab === 'dm'}
                className={`call2-bar-btn ${panelTab === 'people' || panelTab === 'dm' ? 'active' : ''}`}
                onClick={() => setPanelTab('people')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                People
                {danaDmUnread && <span className="call2-dot" />}
              </button>
              <button
                role="tab"
                aria-selected={panelTab === 'chat'}
                className={`call2-bar-btn ${panelTab === 'chat' ? 'active' : ''}`}
                onClick={() => setPanelTab('chat')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                Chat
                {danaDmUnread && <span className="call2-dot" />}
              </button>
              <button
                role="tab"
                aria-selected={panelTab === 'transcript'}
                className={`call2-bar-btn ${panelTab === 'transcript' ? 'active' : ''}`}
                onClick={() => setPanelTab('transcript')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
                Transcript
              </button>
            </div>
          </header>

          <div className="call2-body">
            <div className="call2-stage-row">
              {/* Only the person talking is on stage; everyone is in People. */}
              <div
                className={`call2-stage ${thimblePeek && !isThimbleOpen ? 'peek-clear' : ''} ${
                  !lastVerdict ? '' : zoom.resolved || zoom.tension <= 35 ? 'room-calm' : zoom.tension >= 75 ? 'room-tense' : ''
                }`}
              >
                {speakingName ? (
                  <div className="call2-speaker">
                    <div className="call2-speaker-av" style={{ background: speakerColor(speakingName) }}>
                      <Avatar name={speakingName} bg={speakerColor(speakingName)} talking={!!liveCaption} />
                    </div>
                    <div className="call2-speaker-name">{speakingName}</div>
                    {speakingName === 'You' ? (
                      <div className="call2-speaker-role">Project Lead</div>
                    ) : (
                      roleOf(speakingName) && <div className="call2-speaker-role">{roleOf(speakingName)}</div>
                    )}
                    {liveCaption && (
                      <div className="call2-caption">
                        {/* Screen readers get the whole line once, not every word. */}
                        <span className="sr-only" aria-live="polite">{speakingName}: {liveCaption.text}</span>
                        <p aria-hidden="true">
                          <span className="call2-caption-speaker">{speakingName}</span>
                          <span className="call2-caption-text"><RollingCaption text={liveCaption.text} /></span>
                        </p>
                      </div>
                    )}
                  </div>
                ) : meetingOver ? (
                  <div className="call2-speaker">
                    {danaSatisfied ? (
                      <div className="call2-end-card" role="status">
                        <div className="call2-end-badge">Game complete</div>
                        <h2>{zoom.resolved ? 'The team found a way forward' : 'The meeting is over'}</h2>
                        <p>
                          {zoom.resolved
                            ? "You stepped in when the room went quiet, the team landed on a plan, and Dana's up to date."
                            : "The team didn't settle it this time, but Dana knows where things stand and what happens next."}
                        </p>
                        {debrief ? (
                          <MissionDebriefList debrief={debrief} />
                        ) : debriefStatus === 'error' ? (
                          <>
                            <MissionList className="mission-list end" />
                            <p className="mission-debrief-note">Your debrief didn't load this time.</p>
                          </>
                        ) : (
                          <p className="mission-debrief-note" aria-live="polite">Writing your debrief…</p>
                        )}
                        <div className="call2-end-actions">
                          <a className="call2-end-link" href={THIMBLE_APP_URL} target="_blank" rel="noopener noreferrer">
                            Try the real Thimble
                          </a>
                          <button onClick={() => window.location.reload()}>Play again</button>
                        </div>
                      </div>
                    ) : (
                      <div className="call2-end-card">
                        <div className="call2-end-badge">You left the meeting</div>
                        <h2>Update Dana</h2>
                        <p>She asked to hear how it went. Tell her what the team agreed on, or what's still open.</p>
                        {panelDm !== 'dana' || panelTab !== 'dm' ? (
                          <button onClick={() => openPanelDm('dana')}>Message Dana</button>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="call2-speaker">
                    <div className="call2-waiting" aria-live="polite">
                      {liveCaption?.speaker === 'System'
                        ? liveCaption.text
                        : zoom.resolved
                          ? 'Call resolved.'
                          : introSuggestion
                            ? 'Everyone is waiting for your intro.'
                            : 'Waiting for someone to speak…'}
                    </div>
                  </div>
                )}

                {thimbleTakeover && !meetingOver && (
                  <div className="thimble-takeover" role="dialog" aria-label="Thimble">
                    <header className="thimble-takeover-head">
                      <span className={`thimble-avatar dome-${domeMood}`} />
                      <div>
                        <strong>Thimble</strong>
                        <span>Only you can see this</span>
                      </div>
                      <button className="call2-head-btn" aria-label="Back to the call" title="Back to the call" onClick={endTakeover}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                          <line x1="6" y1="6" x2="18" y2="18" />
                          <line x1="18" y1="6" x2="6" y2="18" />
                        </svg>
                      </button>
                    </header>
                    <div className="thimble-takeover-chat">{thimbleChat}</div>
                    <footer className="thimble-takeover-call">
                      <span className="thimble-takeover-live" aria-live="polite">
                        {liveCaption && liveCaption.speaker !== 'System'
                          ? <><strong>{liveCaption.speaker}:</strong> {renderSpeech(liveCaption.text)}</>
                          : 'The call carries on in the background.'}
                      </span>
                      <button onClick={speakToRoom}>Speak to the room</button>
                    </footer>
                  </div>
                )}

                {/* Thimble floats over the corner and takes no space. */}
                {!thimbleTakeover && <div className="call2-thimble">{stageThimble}</div>}
              </div>
              {thimblePanel}
            </div>

            <aside className="call2-panel">
              {panelTab === 'people' ? (
                <>
                  <div className="call2-panel-head">People</div>
                  <div className="call2-scroll">
                    <section className="call2-mission" aria-label="Your mission">
                      <div className="call2-mission-head">Your mission</div>
                      <MissionList className="mission-list" progress={missionProgress} />
                    </section>
                    <div className="call2-group">In this meeting ({NPC_ORDER.length + 2 + (danaInCall ? 1 : 0)})</div>
                    <div className="call2-row self">
                      <div className="call2-av" style={{ background: speakerColor('You') }}><Avatar name="You" bg={speakerColor('You')} /></div>
                      <div className="call2-row-main">
                        <strong>You</strong>
                        <span>{isMicOpen ? 'Mic on' : 'Mic off'}{handRaised ? ' · hand raised' : ''}</span>
                      </div>
                    </div>
                    <div className="call2-row" onClick={openThimble} title="Open Thimble">
                      <div className="call2-av thimble">
                        <span className={`thimble-avatar dome-${domeMood}`} />
                      </div>
                      <div className="call2-row-main">
                        <strong>Thimble</strong>
                        <span>AI meeting assistant · only you can see it</span>
                      </div>
                    </div>
                    {danaInCall && (
                      <div className="call2-row" onClick={() => setOverlayPersonId('dana')}>
                        <div className={`call2-av ${speakingName === 'Dana' ? 'speaking' : ''}`} style={{ background: speakerColor('Dana') }}>
                          <Avatar name="Dana" bg={speakerColor('Dana')} talking={speakingName === 'Dana' && !!liveCaption} />
                        </div>
                        <div className="call2-row-main">
                          <strong>Dana Kwon</strong>
                          <span>Product Lead{speakingName === 'Dana' ? ' · speaking' : ''}</span>
                        </div>
                      </div>
                    )}
                    {NPC_ORDER.map((id) => {
                      const name = threads[id].displayName
                      const speaking = speakingName === name
                      return (
                        <div key={id} className="call2-row" onClick={() => setOverlayPersonId(id)} title={`About ${name}`}>
                          <div className={`call2-av ${speaking ? 'speaking' : ''}`} style={{ background: speakerColor(name) }}>
                            <Avatar name={name} bg={speakerColor(name)} talking={speaking && !!liveCaption} />
                          </div>
                          <div className="call2-row-main">
                            <strong>{name}</strong>
                            <span>{roleOf(name)}{speaking ? ' · speaking' : ''}</span>
                          </div>
                          <button
                            className="call2-row-act"
                            aria-label={`Message ${name} privately`}
                            title={`Message ${name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              openPanelDm(id)
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                            </svg>
                          </button>
                        </div>
                      )
                    })}
                    {!danaInCall && (
                      <>
                        <div className="call2-group">Left the meeting</div>
                        <div className="call2-row gone" onClick={() => setOverlayPersonId('dana')}>
                          <div className="call2-av" style={{ background: speakerColor('Dana') }}><Avatar name="Dana" bg={speakerColor('Dana')} /></div>
                          <div className="call2-row-main">
                            <strong>Dana Kwon</strong>
                            <span>Product Lead{danaDmArrived ? ' · sent you a message' : ''}</span>
                          </div>
                          {danaDmArrived && (
                            <button
                              className="call2-row-act"
                              aria-label="Read Dana's message"
                              onClick={(e) => {
                                e.stopPropagation()
                                openPanelDm('dana')
                              }}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                              </svg>
                            </button>
                          )}
                        </div>
                        {danaDmArrived && (
                          <button
                            className={`call2-inline-msg ${danaDmUnread ? 'unread' : ''}`}
                            onClick={() => openPanelDm('dana')}
                            aria-label="Open Dana's message"
                          >
                            <span className="call2-inline-msg-text">{danaOpening[0]}</span>
                            <span className="call2-inline-msg-open">Open</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {panelDm && (
                    <button className="call2-dm-dock" onClick={() => setPanelTab('dm')} aria-label={`Expand message with ${dmName(panelDm)}`}>
                      <span className="call2-av small" style={{ background: speakerColor(dmName(panelDm)) }}>
                        <Avatar name={dmName(panelDm)} bg={speakerColor(dmName(panelDm))} />
                      </span>
                      <span className="call2-dm-dock-main">
                        <strong>{panelDm === 'dana' ? 'Dana Kwon' : dmName(panelDm)}</strong>
                        <span>{dmLastLine(panelDm)}</span>
                      </span>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="6 15 12 9 18 15" />
                      </svg>
                    </button>
                  )}
                  {!meetingOver && roomComposer}
                </>
              ) : panelTab === 'chat' ? (
                <>
                  <div className="call2-panel-head">Chat</div>
                  <div className="call2-scroll">
                    <div className="call2-group">Private messages</div>
                    {danaDmArrived && (
                      <div className={`call2-row ${danaDmUnread ? 'unread' : ''}`} onClick={() => openPanelDm('dana')}>
                        <div className="call2-av" style={{ background: speakerColor('Dana') }}><Avatar name="Dana" bg={speakerColor('Dana')} /></div>
                        <div className="call2-row-main">
                          <strong>Dana Kwon</strong>
                          <span className="call2-preview">{dmLastLine('dana')}</span>
                        </div>
                        {danaDmUnread && <span className="call2-unread" />}
                      </div>
                    )}
                    {NPC_ORDER.map((id) => {
                      const t = threads[id]
                      const last = t.messages[t.messages.length - 1]
                      return (
                        <div key={id} className="call2-row" onClick={() => openPanelDm(id)}>
                          <div className="call2-av" style={{ background: speakerColor(t.displayName) }}><Avatar name={t.displayName} bg={speakerColor(t.displayName)} /></div>
                          <div className="call2-row-main">
                            <strong>{t.displayName}</strong>
                            <span className="call2-preview">
                              {last ? `${last.role === 'user' ? 'You: ' : ''}${last.text}` : 'No messages yet'}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {!meetingOver && roomComposer}
                </>
              ) : panelTab === 'dm' && panelDm ? (
                <>
                  <div className="call2-panel-head">
                    <div className="call2-av small" style={{ background: speakerColor(dmName(panelDm)) }}>
                      <Avatar name={dmName(panelDm)} bg={speakerColor(dmName(panelDm))} />
                    </div>
                    <span className="call2-dm-name">{panelDm === 'dana' ? 'Dana Kwon' : dmName(panelDm)}</span>
                    <div className="call2-head-actions">
                      <button className="call2-head-btn" aria-label="Minimise message" title="Minimise" onClick={() => setPanelTab('people')}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                      </button>
                      <button className="call2-head-btn" aria-label="Close message" title="Close" onClick={closePanelDm}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                          <line x1="6" y1="6" x2="18" y2="18" />
                          <line x1="18" y1="6" x2="6" y2="18" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  <div className="captions" ref={panelDm === 'dana' ? danaScrollRef : scrollRef}>
                    <div className="call2-private">
                      Private. Only you and {dmName(panelDm)} see this.
                    </div>
                    {(panelDm === 'dana'
                      ? [
                          ...danaOpening.map((text) => ({ speaker: 'Dana', text })),
                          ...danaThread.map((m) => ({ speaker: m.role === 'you' ? 'You' : 'Dana', text: m.text })),
                        ]
                      : threads[panelDm].messages.map((m) => ({ speaker: m.role === 'user' ? 'You' : dmName(panelDm), text: m.text }))
                    ).map((line, i) => (
                      <div key={i} className={`caption-line speaker-${line.speaker.toLowerCase()} caption-past`}>
                        <div className="caption-avatar" style={{ background: speakerColor(line.speaker) }}>
                          <Avatar name={line.speaker} bg={speakerColor(line.speaker)} />
                        </div>
                        <div className="caption-bubble">
                          <span className="caption-speaker">{line.speaker}</span>
                          <span className="caption-text">{line.text}</span>
                        </div>
                      </div>
                    ))}
                    {panelDm === 'dana' && danaUpdateSending && <div className="call2-typing">Dana is typing…</div>}
                    {panelDm !== 'dana' && isTyping && activeNpc === panelDm && (
                      <div className="call2-typing">{dmName(panelDm)} is typing…</div>
                    )}
                  </div>
                  {panelDm === 'dana' && !meetingOver ? (
                    <div className="call2-readonly">Dana is in another meeting. Message her once you've left the call.</div>
                  ) : panelDm === 'dana' && danaSatisfied ? (
                    <div className="call2-readonly">Dana's up to date.</div>
                  ) : panelDm === 'dana' ? (
                    <div className="team-composer">
                      <input
                        value={danaUpdateDraft}
                        onChange={(e) => setDanaUpdateDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') sendDanaUpdate()
                        }}
                        placeholder="Tell Dana how it went"
                        disabled={!sessionId || danaUpdateSending}
                        autoFocus
                      />
                      <button onClick={sendDanaUpdate} disabled={!sessionId || danaUpdateSending || !danaUpdateDraft.trim()}>
                        Send
                      </button>
                    </div>
                  ) : (
                    <div className="team-composer">
                      <input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={sessionId ? `Message ${threads[panelDm].displayName} privately` : 'Connecting...'}
                        disabled={!sessionId || isTyping}
                      />
                      <button onClick={sendMessage} disabled={!sessionId || isTyping || !draft.trim()}>
                        Send
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="call2-panel-head">Transcript</div>
                  <div className="captions" ref={zoomScrollRef}>
                    {zoom.transcript.map((line, i) => {
                      const isLast = i === zoom.transcript.length - 1 && !zoomSending && !liveCaption
                      return (
                        <div
                          key={i}
                          className={`caption-line speaker-${line.speaker.toLowerCase()} ${isLast ? 'caption-current' : 'caption-past'}`}
                        >
                          <div className="caption-avatar" style={{ background: speakerColor(line.speaker) }}>
                            <Avatar name={line.speaker} bg={speakerColor(line.speaker)} />
                          </div>
                          <div className="caption-bubble">
                            <span className="caption-speaker">{line.speaker}</span>
                            <span className="caption-text">{renderSpeech(line.text)}</span>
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

                  {/* The judge's read, for development only. Players never see it. */}
                  {SHOW_DEBUG && lastVerdict && (
                    <div className="decisions-strip">
                      <div className="decisions-label">Last read</div>
                      <div style={{ fontSize: 12 }}>
                        structural cause: <strong>{String(lastVerdict.names_structural_cause)}</strong> · Δtension{' '}
                        <strong>{lastVerdict.room_tension_delta}</strong>
                      </div>
                    </div>
                  )}

                  {roomComposer}
                </>
              )}
            </aside>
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
                <SpeakerIcon on={voiceEnabled} />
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
              <div className={`stage ${thimblePeek && !isThimbleOpen ? 'peek-clear' : ''}`}>
                {retro.phase === 'break' ? (
                  <div className="stage-empty">Meeting on hold — DM whoever you want to talk to, then resume.</div>
                ) : retro.phase === 'resolved' ? (
                  <div className="stage-empty">Retro ended.</div>
                ) : retro.phase === 'not_started' ? (
                  <div className="stage-empty">Waiting for the call to start…</div>
                ) : speakingName && speakingName !== 'You' ? (
                  <div className="stage-speaker">
                    <div className="stage-avatar" style={{ background: speakerColor(speakingName) }}>{speakingName[0]}</div>
                  </div>
                ) : (
                  <div className="stage-empty">Waiting for someone to speak…</div>
                )}
                {liveCaption && (
                  <div className="stage-caption" aria-live="polite">
                    {liveCaption.speaker !== 'System' && <span className="stage-caption-speaker">{liveCaption.speaker} is speaking</span>}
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
                      <Avatar name={line.speaker} bg={speakerColor(line.speaker)} />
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

              {SHOW_DEBUG && lastRetroVerdict && (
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
                Last Thursday · Sprint review
              </span>
              <span className="call-subtitle">Playback: the last time points turned into days</span>
            </div>
            <span className="call-timer">
              {formatCallTime(recordingPosition)} / {formatCallTime(recordingDuration)}
            </span>
          </header>

          <div className="meeting-main" style={{ padding: '20px', flex: '1 1 auto' }}>
            <div className="participant-row">
              {['Dana', 'Marcus', 'Priya', 'Theo'].map((name) => {
                const activeLine = [...RECORDING_SCRIPT].reverse().find((l) => l.t <= recordingPosition)
                const isSpeaking = recordingPlaying && activeLine && activeLine.speaker === name && recordingPosition - activeLine.t < 4
                const color = speakerColor(name)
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
                <div className="recording-empty">Press play to listen in on last sprint's review.</div>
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

          {SHOW_DEBUG && thread.lastMove && (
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

function SpeakerIcon({ on }: { on: boolean }) {
  // Feather volume-2 / volume-x, to match the other call icons
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F6F1E7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {on ? (
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
      ) : (
        <>
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </>
      )}
    </svg>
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
