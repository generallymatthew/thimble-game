export type NpcId = 'marcus' | 'priya' | 'devon' | 'dev_manager' | 'dev_lead' | 'ux_designer' | 'copywriter'

export const CONSTRAINT_TO_NPC: Record<string, NpcId> = {
  estimates_became_promises: 'marcus',
  open_to_a_forecast: 'marcus',
  vp_friday_dates: 'priya',
  slipped_dates_land_on_priya: 'priya',
  hasnt_opened_reporting_code: 'devon',
  avoiding_taking_sides: 'devon',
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
  title: 'Saved filters on the reports dashboard',
  status: 'To Do',
  reporter: 'Priya',
  assignee: 'Theo',
  description:
    "Customers rebuild their report filters from scratch on every visit. Let them save a set of filters and reapply it in one click. Top request from the Q4 customer survey.",
  comments: [
    {
      id: 'c1',
      author: 'Priya',
      role: 'Project Manager',
      body: 'Theo estimated 2 points in Team Sync. Pencilling this in for Wednesday.',
    },
    {
      id: 'c2',
      author: 'Marcus',
      role: 'Lead Engineer',
      body: "Points aren't days. Can we hold off on a date until someone has looked at the reporting code?",
    },
    {
      id: 'c3',
      author: 'Code Owners Bot',
      role: 'automation',
      body: 'reports/ last changed 26 months ago. Test coverage: 11%. No current code owner.',
    },
    {
      id: 'c4',
      author: 'Calendar',
      role: 'automation',
      requiresNpc: 'priya',
      body: 'Recurring: Q4 delivery dates check-in with the VP of Product. Fridays 9:00am. Required: Priya.',
    },
    {
      id: 'c5',
      author: 'Marcus',
      role: 'Lead Engineer',
      requiresNpc: 'marcus',
      body: "Fine with giving leadership a range once we've looked. Just not a promise built on a guess. Seen where that goes.",
    },
    {
      id: 'c6',
      author: 'Theo',
      role: 'Backend Engineer',
      requiresNpc: 'devon',
      body: "Haven't opened reports/ yet. Give me a day in there and I can give a real estimate.",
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
    title: 'Project Lead',
    team: 'New this week. Reports to Dana.',
    relationship: "Dana's new hire. This is your first meeting with the team.",
    whatHappened: 'Introduced yourself, then watched the story points argument start. Dana asked you to step in after she left.',
  },
  {
    id: 'dana',
    name: 'Dana Kwon',
    title: 'Product Lead',
    team: 'Product. Your manager.',
    relationship: 'Hired you. Joined the call to observe, not to run it.',
    whatHappened: 'Left mid-argument for another call. Messaged you to step in and update her afterwards.',
  },
  {
    id: 'marcus',
    name: 'Marcus',
    title: 'Lead Engineer',
    team: 'Engineering',
    relationship: 'Looks after the architecture and most of the code reviews.',
    whatHappened: "Told Priya that story points measure relative size, not time, and that he won't build a deadline on a gut call.",
  },
  {
    id: 'priya',
    name: 'Priya',
    title: 'Project Manager / Scrum Master',
    team: 'Product',
    relationship: 'Runs the sprints and keeps the roadmap on track. Reports dates to leadership.',
    whatHappened: "Turned Theo's two points into two days and pencilled in Wednesday. Said leadership asks her for dates, not relative sizes.",
  },
  {
    id: 'devon',
    name: 'Theo',
    title: 'Backend Engineer',
    team: 'Engineering',
    relationship: 'Works mostly on APIs and the database. Picked up the saved filters ticket.',
    whatHappened: "Said 'probably a two, maybe a three'. Camera off and silent since the argument started.",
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
  { t: 0, speaker: 'Priya', text: "Okay, sprint review. First up, the CSV export. Theo, where did we land?" },
  { t: 7, speaker: 'Theo', text: 'It shipped this morning.' },
  { t: 12, speaker: 'Priya', text: "This morning. We sized that at three points and I told leadership three days. That was a week and a half ago." },
  { t: 23, speaker: 'Theo', text: 'The export code was older than we thought. Nobody had touched it in years.' },
  { t: 31, speaker: 'Marcus', text: "Which is the problem with turning points into days. Three points said how big it was compared to other work. It never said Thursday." },
  { t: 43, speaker: 'Priya', text: "Then what do I tell them, Marcus? 'It's a three' doesn't mean anything upstairs." },
  { t: 52, speaker: 'Marcus', text: "Better that than a date nobody has checked." },
  { t: 59, speaker: 'Priya', text: "Fine. I'll go explain this one upstairs. Again." },
  { t: 66, speaker: 'Priya', text: "Theo, anything else on the export?" },
  { t: 72, speaker: 'Theo', text: 'No. All good.' },
  { t: 77, speaker: 'Priya', text: "Okay. Next item." },
  { t: 82, speaker: 'System', text: '[recording ends]' },
]
