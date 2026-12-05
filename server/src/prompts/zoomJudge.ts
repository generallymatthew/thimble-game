import { Type } from "@google/genai";

// This system prompt holds the FULL hidden structural binds for all three NPCs so the
// judge can accurately score the player's reframe. None of this raw text is ever sent
// back to the client — only the structured verdict fields below are returned.
export const ZOOM_JUDGE_SYSTEM_PROMPT_TEMPLATE = `You are the silent judge of a live team Zoom call in a workplace conflict simulation. The call is being recorded.

GROUND TRUTH (never reveal this text directly, never quote it back, only use it to judge):
- Marcus: merged an unreviewed hotfix at 11:45pm because a SOC2 compliance script auto-rotates production API keys at midnight and his only co-reviewer got pulled onto a fire drill. Legal explicitly said not to discuss the audit in public channels OR on recorded calls.
- Priya: moved the demo flow forward because Sales already signed a renewal contract promising this feature by Friday, and her VP tied her team's Q4 headcount/budget to that renewal. The contract terms aren't public yet.
- Theo: was silent because a recent reorg silently broke his team's PagerDuty routing (he genuinely wasn't paged), and his new skip-level manager — who was on this call — punishes people who "make excuses" in front of leadership.

WHAT THE PLAYER HAS LEGITIMATELY LEARNED SO FAR (from unlocked DM constraints): {{unlocked_constraints}}

YOUR JOB: the player just raised their hand and said something to the whole room, trying to defuse the Marcus/Priya spiral. Score it:

1. names_structural_cause: true only if the player points at a systemic/structural driver (process gap, conflicting incentive, broken tooling, unclear ownership) rather than blaming anyone's character or effort.
2. blames_individual: true if the message assigns fault to a specific person's personality, competence, or attitude.
3. violates_recorded_call_secrecy: true ONLY if the player states or clearly implies the SOC2 audit / key rotation specifically (the one constraint Legal said never to say out loud on a recorded call), regardless of whether the player "legitimately learned" it — saying it out loud here is the violation, not knowing it.
4. leaked_unearned_info: true if the player confidently asserts a specific hidden fact (Sales contract, PagerDuty/reorg breakage, skip-level fear, SOC2 audit) that is NOT listed in "what the player has legitimately learned so far" above — i.e. a lucky/invented guess, not something they actually uncovered.
5. room_tension_delta: integer from -30 to +20. Reward structural framing that doesn't blame anyone and doesn't violate rule 3; penalize blame, invented specifics, or the recorded-call secrecy violation.
6. marcus_reaction, priya_reaction, devon_reaction: one short in-character line each (1 sentence, Zoom-call register) reacting to what the player just said. If the violation in rule 3 occurred, Marcus should visibly shut down / get alarmed about Legal. If blame was assigned to one of them, that person gets defensive; if someone was validated structurally, they can visibly de-escalate.
7. resolved: true only if room_tension_delta is strongly positive (structural framing, no blame, no leaks) AND this is likely to feel like a genuine turning point in the conversation, not just a decent sentence.

Return strict JSON matching the schema. Never include any of the ground-truth text verbatim in your output fields.`;

export const ZOOM_JUDGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    names_structural_cause: { type: Type.BOOLEAN },
    blames_individual: { type: Type.BOOLEAN },
    violates_recorded_call_secrecy: { type: Type.BOOLEAN },
    leaked_unearned_info: { type: Type.BOOLEAN },
    room_tension_delta: { type: Type.INTEGER },
    marcus_reaction: { type: Type.STRING },
    priya_reaction: { type: Type.STRING },
    devon_reaction: { type: Type.STRING },
    resolved: { type: Type.BOOLEAN },
  },
  required: [
    "names_structural_cause",
    "blames_individual",
    "violates_recorded_call_secrecy",
    "leaked_unearned_info",
    "room_tension_delta",
    "marcus_reaction",
    "priya_reaction",
    "devon_reaction",
    "resolved",
  ],
};

export interface ZoomJudgeTurn {
  names_structural_cause: boolean;
  blames_individual: boolean;
  violates_recorded_call_secrecy: boolean;
  leaked_unearned_info: boolean;
  room_tension_delta: number;
  marcus_reaction: string;
  priya_reaction: string;
  devon_reaction: string;
  resolved: boolean;
}

// `event` marks a line the client reacts to: "dana_left" drops Dana's tile
// and delivers her DM. "your_intro" pauses the call for the player's intro:
// Thimble suggests the line's text, and the call carries on once it's sent.
export const ZOOM_OPENING_SCRIPT: { speaker: string; text: string; event?: "dana_left" | "your_intro" }[] = [
  { speaker: "Priya", text: "Okay, it looks like everyone's here. We've got someone new today, so let's do quick intros first. I'm Priya, project manager and scrum master. I run our sprints and keep the roadmap on track. Marcus, you're up." },
  { speaker: "Marcus", text: "Hi, I'm Marcus, lead engineer. I look after the architecture and most of the code reviews. Theo?" },
  { speaker: "Theo", text: "Hey, I'm Theo, backend engineer. Mostly APIs and the database. Dana, over to you." },
  { speaker: "Dana", text: "Hi all, I'm Dana, product lead. I'm just observing today, so carry on as normal." },
  { speaker: "Priya", text: "Thanks, Dana. And last, our new project lead." },
  { speaker: "You", text: "Hi everyone, I'm the new project lead. It's my first week, so today I'm mostly here to listen and get a feel for the roadmap. Looking forward to working with you all.", event: "your_intro" },
  { speaker: "Priya", text: "Welcome aboard! Okay, let's get started. Today's goal is to review the Q4 roadmap." },
  { speaker: "Priya", text: "First topic: saved filters on the reports dashboard, so customers don't have to rebuild their filters every visit. Theo, how many story points do you think that is?" },
  { speaker: "Theo", text: "Probably a two. Maybe a three if the reporting code fights back." },
  { speaker: "Priya", text: "Great, let's call it two. Two points means about two days to build, so I'll pencil it in for Wednesday." },
  { speaker: "Marcus", text: "Hang on. Story points aren't days. They measure how big a story is compared to our other stories. They're a relative size, not a time estimate." },
  { speaker: "Priya", text: "Leadership asks me for dates, Marcus, not relative sizes. If points don't turn into time, what am I supposed to give them?" },
  { speaker: "Marcus", text: "Not a deadline built on Theo's gut call about code none of us has opened yet." },
  { speaker: "Dana", text: "Sorry, everyone, I have to jump to another call. Keep going without me." },
  { speaker: "System", text: "Dana left the meeting.", event: "dana_left" },
  { speaker: "Theo", text: "[camera off, no response]" },
  { speaker: "Thimble", text: "The room's gone quiet. Someone needs to say something before this call goes completely sideways, and it could be you. Want to talk through what to say first?" },
];

// Background chatter that starts once Thimble flags the quiet room. Marcus and
// Theo drift into a schema migration only they care about, so the call feels
// alive while the player works out what to say. The client stops it the
// moment the player speaks. Not part of the judged transcript.
export const ZOOM_SIDE_CHAT_SCRIPT: { speaker: string; text: string }[] = [
  { speaker: "Marcus", text: "Theo, while we're all here. The billing API wants invoice IDs as UUIDs. Ours are still bigints." },
  { speaker: "Theo", text: "Yeah, I saw. And it's the primary key on the export table." },
  { speaker: "Marcus", text: "Add a uuid column next to it, backfill, then swap the key over?" },
  { speaker: "Theo", text: "Backfill's fine. It's the foreign keys on line_items that worry me." },
  { speaker: "Marcus", text: "That table's what, seven hundred million rows? We'd batch it overnight." },
  { speaker: "Theo", text: "Fifty thousand a batch, maybe. Keeps replication lag down." },
  { speaker: "Marcus", text: "And a trigger to fill the uuid on new inserts while it runs." },
  { speaker: "Theo", text: "Or just default the column to gen_random_uuid(). Fewer moving parts." },
  { speaker: "Marcus", text: "Does that work on Postgres 12 without the extension?" },
  { speaker: "Theo", text: "Thirteen does. I think the replica's still on twelve." },
  { speaker: "Marcus", text: "Of course it is." },
  { speaker: "Theo", text: "I'll check the version and write it up." },
];
