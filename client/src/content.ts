export type NpcId = 'marcus' | 'priya' | 'devon' | 'dev_manager' | 'dev_lead' | 'ux_designer' | 'copywriter'

export const CONSTRAINT_TO_NPC: Record<string, NpcId> = {
  soc2_key_rotation: 'marcus',
  legal_gag_order: 'marcus',
  sales_contract_commitment: 'priya',
  headcount_freeze_risk: 'priya',
  pagerduty_reorg_breakage: 'devon',
  skiplevel_fear: 'devon',
  upward_predictability_pressure: 'dev_manager',
  no_other_signal: 'dev_manager',
  estimation_padding_risk: 'dev_lead',
  judgment_under_fire: 'dev_lead',
  prior_team_estimate_collapse: 'ux_designer',
  not_textbook_neutral: 'ux_designer',
  launch_deadline_squeeze: 'copywriter',
}

export interface TicketComment {
  id: string
  author: string
  role: string
  body: string
  requiresNpc?: NpcId
}

export const TICKET = {
  key: 'PLAT-4521',
  title: 'Hotfix merged without review ahead of Q4 roadmap demo',
  status: 'In Review',
  reporter: 'Dana Kwon',
  assignee: 'Marcus',
  description:
    "A hotfix landed on staging at 11:45pm Monday with no second reviewer on record. It surfaced during the Q4 Roadmap Review call and derailed the rest of the agenda. Opening this ticket to track root cause and follow-up.",
  comments: [
    {
      id: 'c1',
      author: 'Dana Kwon',
      role: 'PM',
      body: "Can someone explain why this went out without a second reviewer? This is the second time this quarter.",
    },
    {
      id: 'c2',
      author: 'QA Bot',
      role: 'automation',
      body: 'Regression suite: 142/144 passed. 2 known-flaky tests skipped per existing waiver.',
    },
    {
      id: 'c3',
      author: 'Priya',
      role: 'Product',
      body: "Flagging — this needs to go out by Friday for the renewal demo. Would rather not slip it.",
    },
    {
      id: 'c4',
      author: 'Security Bot',
      role: 'automation',
      requiresNpc: 'marcus',
      body: '⚠️ Automated: production API key rotation executed 2026-11-24 00:00 UTC. Pre-rotation deploy window closed at 23:45 Monday.',
    },
    {
      id: 'c5',
      author: 'Sales Ops',
      role: 'automation',
      requiresNpc: 'priya',
      body: 'Contract Q4-RNW-1182 countersigned — Friday deliverable confirmed to the customer. cc leadership.',
    },
    {
      id: 'c6',
      author: 'Infra Bot',
      role: 'automation',
      requiresNpc: 'devon',
      body: 'Escalation policy audit: 3 services reassigned by the Nov reorg, 1 with no confirmed on-call owner.',
    },
  ] as TicketComment[],
}

export interface Person {
  id: string
  name: string
  title: string
  team: string
  relationship: string
  whatHappened: string
}

export const PEOPLE: Person[] = [
  {
    id: 'you',
    name: 'You',
    title: 'Cross-functional PM',
    team: 'Floats between Product and Eng',
    relationship: "Dana's trusted peer — she asked you to check in quietly, not investigate officially.",
    whatHappened: "Weren't on the call. Got looped in by Dana right after it fell apart.",
  },
  {
    id: 'dana',
    name: 'Dana Kwon',
    title: 'Product Manager',
    team: 'Runs the Q4 Roadmap Review series',
    relationship: 'Looped you in. Not personally implicated — just wants the team functional before the next sync.',
    whatHappened: "Ran the call. Tried to keep it constructive, ended it early when it derailed.",
  },
  {
    id: 'marcus',
    name: 'Marcus',
    title: 'Senior Backend Engineer',
    team: 'Platform / Infra',
    relationship: 'Owns the deploy pipeline Priya\'s feature ships through.',
    whatHappened: 'Merged a hotfix to staging at 11:45pm with no second reviewer — the thing that kicked off the blowup. Pushed back hard on the call when questioned.',
  },
  {
    id: 'priya',
    name: 'Priya',
    title: 'Product Lead, Growth',
    team: 'Product',
    relationship: "Driving the feature Marcus's pipeline ships. Snapped at him mid-call.",
    whatHappened: "Said the Friday date 'isn't arbitrary' but wouldn't say why on the call. Asked to stop discussing it on a recorded line.",
  },
  {
    id: 'devon',
    name: 'Devon',
    title: 'Site Reliability Engineer',
    team: 'Platform / Infra (new org, reports up a different chain since the reorg)',
    relationship: 'Was on-call during a related outage the night before.',
    whatHappened: "Camera off almost the whole call. When asked directly, said 'nothing to add' and went quiet.",
  },
  {
    id: 'dev_manager',
    name: 'Dev Manager',
    title: 'Engineering Manager',
    team: 'Eng',
    relationship: "Runs the sprint retro, reports delivery predictability up his own chain.",
    whatHappened: "Opened the retro by pointing out three straight sprints of missed committed points. Didn't concede ground when pushed back on.",
  },
  {
    id: 'dev_lead',
    name: 'Dev Lead',
    title: 'Tech Lead',
    team: 'Eng',
    relationship: "Owns estimation for the team, writes and reviews most of the code himself.",
    whatHappened: "Pushed back hard on tying points to time, then muted his mic and turned his camera off when it got personal.",
  },
  {
    id: 'ux_designer',
    name: 'UX Designer',
    title: 'Product Designer',
    team: 'Design',
    relationship: "Sits in on retros, has strong opinions on agile process.",
    whatHappened: "Jumped in to defend the Dev Lead on agile-process grounds. Didn't back down when the Dev Manager stayed unconvinced.",
  },
  {
    id: 'copywriter',
    name: 'Copywriter',
    title: 'Copywriter',
    team: 'Marketing',
    relationship: "Needs sign-off on launch copy, unrelated to the retro.",
    whatHappened: "Interrupted the retro mid-argument asking for approval. Landed flat — the room didn't respond.",
  },
]

export interface RecordingLine {
  t: number
  speaker: string
  text: string
}

export const RECORDING_SCRIPT: RecordingLine[] = [
  { t: 0, speaker: 'Dana', text: "Let's do a quick walkthrough before we wrap the sprint. Priya, go ahead." },
  { t: 7, speaker: 'Priya', text: "Sure — the updated flow is live in staging, we're on track to demo this Friday for the renewal." },
  { t: 17, speaker: 'Marcus', text: "Hold on — staging got a hotfix merged at midnight with no second reviewer. That's not 'on track', that's unvetted." },
  { t: 29, speaker: 'Priya', text: "It passed the full suite, Marcus. We don't have time to relitigate every merge." },
  { t: 38, speaker: 'Dana', text: "Let's keep this constructive. Marcus, what's your concern specifically?" },
  { t: 46, speaker: 'Marcus', text: "My concern is we're shipping changes nobody signed off on, to hit an arbitrary date." },
  { t: 57, speaker: 'Priya', text: "It's not arbitrary. I can't get into why right now." },
  { t: 66, speaker: 'Dana', text: 'Devon, you were on last night for the related outage — anything to add?' },
  { t: 74, speaker: 'Devon', text: '...nothing to add.' },
  { t: 80, speaker: 'Marcus', text: 'Convenient.' },
  { t: 87, speaker: 'Priya', text: "Can we not do this on a recorded call?" },
  { t: 95, speaker: 'Dana', text: "Okay — let's park this and regroup after. Ending it here." },
  { t: 103, speaker: 'System', text: '[call ended]' },
]
