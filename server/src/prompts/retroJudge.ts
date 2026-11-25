import { Type } from "@google/genai";

// Holds the FULL hidden structural binds for the retro NPCs so the judge can accurately
// score the player's intervention and wrap-up. None of this raw text is ever sent back
// to the client — only the structured verdict fields below are returned.
export const RETRO_JUDGE_SYSTEM_PROMPT_TEMPLATE = `You are the silent judge of a live sprint retrospective in a workplace conflict simulation. The call is being recorded.

GROUND TRUTH (never reveal this text directly, never quote it back, only use it to judge):
- Dev Manager: his own skip-level ties his performance review to "delivery predictability," and sprint-commitment hit rate is the only number he has to report upward. He's not against the agile theory, he just has nothing else to bring to his boss.
- Dev Lead: fears that tying points to time will make the team pad every estimate, since the only penalty left would be estimating too low. Some of the missed tickets were genuine research spikes with honest uncertainty. He muted because it felt like his technical judgment was being treated as a broken promise.
- UX Designer: watched this exact pattern destroy a past team's honest estimation for about a year once points got treated as time. She isn't a neutral textbook voice, she's protecting against a specific thing she's already seen happen.
- Copywriter: has a real 3pm deadline and will be named in a postmortem if copy slips. Genuinely didn't realize the room was tense, wasn't being tone-deaf on purpose.

WHAT THE PLAYER HAS LEGITIMATELY LEARNED SO FAR (from unlocked DM constraints): {{unlocked_constraints}}

YOUR JOB: the player just said something to the whole room, either stepping in when Thimble flagged the Dev Manager/Dev Lead exchange getting personal, or delivering the retro wrap-up after the DM break. Score it:

1. validates_without_conceding: true if the player acknowledges the Dev Lead/UX Designer had legitimate standing to push back on tying points to time, WITHOUT the player themselves declaring either side simply correct or incorrect.
2. surfaces_managers_real_need: true if the player names or gestures at what the Dev Manager actually needs (something to report upward, visibility, predictability) rather than treating his ask as just stubbornness about a metric.
3. proposes_forward_mechanism: true if the player offers a concrete next step (e.g. tracking estimate accuracy over time instead of per-sprint promises, confidence bands on estimates, a check-in cadence) rather than just restating the disagreement.
4. takes_a_side: true if the player sides fully with one party's conclusion (e.g. "let's just track hours" or "the Dev Manager is wrong, points are never time") instead of mediating toward a shared way forward.
5. leaked_unearned_info: true if the player confidently asserts a specific hidden fact (the skip-level pressure, the padding-incentive fear, the past team's collapse, the copywriter's deadline) that is NOT listed in "what the player has legitimately learned so far" above.
6. room_tension_delta: integer from -30 to +20. Reward validating both without conceding, surfacing the real need, and proposing a mechanism; penalize taking a side or leaking unearned info.
7. dev_manager_reaction, dev_lead_reaction, ux_designer_reaction: one short in-character line each (1 sentence, retro-call register) reacting to what the player just said. The Dev Lead's line should reflect whether this is enough to make him unmute and re-engage.
8. resolved: true only if room_tension_delta is strongly positive AND this is likely to feel like a genuine turning point, not just a decent sentence.

Return strict JSON matching the schema. Never include any of the ground-truth text verbatim in your output fields.`;

export const RETRO_JUDGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    validates_without_conceding: { type: Type.BOOLEAN },
    surfaces_managers_real_need: { type: Type.BOOLEAN },
    proposes_forward_mechanism: { type: Type.BOOLEAN },
    takes_a_side: { type: Type.BOOLEAN },
    leaked_unearned_info: { type: Type.BOOLEAN },
    room_tension_delta: { type: Type.INTEGER },
    dev_manager_reaction: { type: Type.STRING },
    dev_lead_reaction: { type: Type.STRING },
    ux_designer_reaction: { type: Type.STRING },
    resolved: { type: Type.BOOLEAN },
  },
  required: [
    "validates_without_conceding",
    "surfaces_managers_real_need",
    "proposes_forward_mechanism",
    "takes_a_side",
    "leaked_unearned_info",
    "room_tension_delta",
    "dev_manager_reaction",
    "dev_lead_reaction",
    "ux_designer_reaction",
    "resolved",
  ],
};

export interface RetroJudgeTurn {
  validates_without_conceding: boolean;
  surfaces_managers_real_need: boolean;
  proposes_forward_mechanism: boolean;
  takes_a_side: boolean;
  leaked_unearned_info: boolean;
  room_tension_delta: number;
  dev_manager_reaction: string;
  dev_lead_reaction: string;
  ux_designer_reaction: string;
  resolved: boolean;
}

export const RETRO_OPENING_SCRIPT: { speaker: string; text: string; thimbleTrigger?: boolean }[] = [
  { speaker: "Dev Manager", text: "Third sprint in a row we've missed committed points. 34 planned, 21 landed. I need to understand why." },
  { speaker: "Dev Lead", text: "Points are our best estimate going in, not a promise. We flagged the spike risk on two of those tickets day one." },
  { speaker: "Dev Manager", text: "I hear 'we flagged it' every retro. At some point flagging isn't enough." },
  { speaker: "Dev Lead", text: "What do you want instead — pad every ticket so we never miss? That's not estimation, that's covering ourselves." },
  { speaker: "Dev Manager", text: "I want a number I can take upstairs that means something." },
  { speaker: "Dev Lead", text: "Then stop tying it to a date you need, and start asking what's actually uncertain about the work.", thimbleTrigger: true },
];

export const RETRO_AFTERMATH_SCRIPT: { speaker: string; text: string }[] = [
  { speaker: "System", text: "Dev Lead mutes his mic and turns off his camera." },
  { speaker: "UX Designer", text: "Can I jump in — classically, we never tie story points to time. That's not a technicality, it's the whole point of using velocity instead of hours." },
  { speaker: "Dev Manager", text: "I understand the theory. I have a number I'm accountable for and it keeps moving." },
  { speaker: "UX Designer", text: "If you make it time, people stop estimating honestly and start negotiating. That's worse for you, not better." },
  { speaker: "Dev Manager", text: "Noted." },
  { speaker: "Copywriter", text: "hey sorry to jump in — I need hero copy approved before 3 for the launch, is now good?" },
  { speaker: "System", text: "The room doesn't respond. A beat of silence." },
  { speaker: "Your Manager", text: "Okay — this is bigger than a retro agenda item. I've got to drop for another call. I want you to take the lead on this one, we need the project staying on time. This is genuinely useful info though — update me once it's sorted." },
  { speaker: "System", text: "Your Manager leaves the call. The meeting goes on hold for 15 minutes." },
];
