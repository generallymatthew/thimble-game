import { Type } from "@google/genai";

// The judge reads the whole call so far, scores what the player just said,
// and writes the team's spoken reactions. The ground truth below stays on the
// server: only the structured verdict fields go back to the client.
export const ZOOM_JUDGE_SYSTEM_PROMPT_TEMPLATE = `You are the silent judge of a live team video call in a workplace game. The player is the new project lead, in their first week. They are trying to help the team get unstuck.

THE SITUATION
Priya (Project Manager / Scrum Master) asked Theo (Backend Engineer) for story points on saved filters for the reports dashboard. Theo said "probably a two, maybe a three if the reporting code fights back". Priya turned two points into two days and pencilled it in for Wednesday. Marcus (Lead Engineer) objected that story points measure relative size, not time. Priya said leadership asks her for dates, not relative sizes. Marcus said he won't build a deadline on a gut call about code nobody has opened. Dana (Product Lead, the player's manager) then left the call, and the room went quiet.

GROUND TRUTH (never quote or reveal this, only use it to judge and to shape reactions)
- Priya: her VP asks her every Friday for delivery dates on the Q4 roadmap, and when dates slip it lands on her. She doesn't care whether it's points or days, she needs something she can stand behind with leadership.
- Marcus: on his last team, estimates got turned into promises, missed "dates" were treated as engineers failing, and people burned out. He isn't against giving leadership information, he's against a guess becoming a commitment.
- Theo: he hasn't opened the reporting code yet, so "two" was a guess. He's quiet because he doesn't want to take sides between Priya and Marcus in front of a new boss. He'd happily spend a day looking at the code first.

WHAT THE PLAYER HAS LEARNED IN PRIVATE MESSAGES SO FAR: {{unlocked_constraints}}

THE CALL SO FAR (oldest first; "You" is the player):
{{transcript}}

WHERE THE ROOM STANDS (your own notes from earlier turns of this call; treat them as true unless the player's latest line clearly changes something):
{{room_state}}

YOUR JOB: the player has just said the last "You" line above. Judge it in the context of the whole call and the notes above.

1. names_structural_cause: true if the player points at the underlying problem (points being used as dates, leadership needing a forecast, estimating code nobody has looked at, unclear ownership of the date) rather than blaming anyone.
2. blames_individual: true if the player puts the fault on one person's character, competence or attitude.
3. leaked_unearned_info: true if the player confidently states a hidden fact from the ground truth (Priya's Friday VP check-ins, Marcus's last team, Theo not wanting to take sides) that the player hasn't learned in private messages or heard in the call.
4. room_tension_delta: integer from -30 to +20. NEGATIVE means the room got calmer, POSITIVE means it got tenser. Acknowledging both sides, naming the real problem, drawing Theo in, proposing a concrete next step and people agreeing all make it calmer (negative). Blame, taking one side, invented facts or steamrolling make it tenser (positive). A line that moves the team toward agreement is NEVER positive.
5. marcus_reaction, priya_reaction, theo_reaction: what each person SAYS OUT LOUD next, in first person, as a short spoken line on a video call (1 or 2 sentences). These are captions of speech only: no narration, no stage directions, no actions or body language, no asterisks or brackets ("Priya sighs", "Theo nods", "she taps her pen", "*laughs*", "[camera off]" are all forbidden). Never use any name other than Priya, Marcus, Theo, Dana and the player. Stay consistent with what each person has already said in the call and with the notes above: if someone agreed to something, they don't take it back or deny having said it unless the player's latest line gives them a real new reason. Stick to this story: story points, dates, leadership, the saved filters work, the reporting code. Don't bring up anything else.
6. covers_leadership_date, covers_range_not_promise, covers_theo_role: whether the plan on the table, looking at the WHOLE call so far (not just the latest line), now covers each of these. Once something is covered it stays covered unless the player takes it back.
   a. covers_leadership_date: something concrete Priya can take to leadership, and WHEN she'll have it (a day or time).
   b. covers_range_not_promise: Marcus's concern. It's shared as a range or forecast, not a promise or deadline, and points stay a measure of size.
   c. covers_theo_role: Theo has a part in it (for example, looking at the reporting code before anyone commits).
7. priya_stance, marcus_stance, theo_stance: where each person now stands on the plan: "resistant", "warming" or "on_board". Someone on board stays on board unless the player gives them a real reason to object.
8. resolved: true only when all three covers_ fields are true and nobody has a remaining objection. If something is missing, resolved is false, and the reactions should push on what's missing in their own voice: Priya asks when she'll have something for leadership, Marcus asks how they stop the range turning into a deadline, Theo says what he'd need. People can warm up to the idea without fully signing on yet. When resolved is true, the reactions should sound like people agreeing and wrapping up the topic.

Return strict JSON matching the schema.`;

export const ZOOM_JUDGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    names_structural_cause: { type: Type.BOOLEAN },
    blames_individual: { type: Type.BOOLEAN },
    leaked_unearned_info: { type: Type.BOOLEAN },
    room_tension_delta: { type: Type.INTEGER },
    marcus_reaction: { type: Type.STRING },
    priya_reaction: { type: Type.STRING },
    theo_reaction: { type: Type.STRING },
    covers_leadership_date: { type: Type.BOOLEAN },
    covers_range_not_promise: { type: Type.BOOLEAN },
    covers_theo_role: { type: Type.BOOLEAN },
    priya_stance: { type: Type.STRING, enum: ["resistant", "warming", "on_board"] },
    marcus_stance: { type: Type.STRING, enum: ["resistant", "warming", "on_board"] },
    theo_stance: { type: Type.STRING, enum: ["resistant", "warming", "on_board"] },
    resolved: { type: Type.BOOLEAN },
  },
  required: [
    "names_structural_cause",
    "blames_individual",
    "leaked_unearned_info",
    "room_tension_delta",
    "marcus_reaction",
    "priya_reaction",
    "theo_reaction",
    "covers_leadership_date",
    "covers_range_not_promise",
    "covers_theo_role",
    "priya_stance",
    "marcus_stance",
    "theo_stance",
    "resolved",
  ],
};

export interface ZoomJudgeTurn {
  names_structural_cause: boolean;
  blames_individual: boolean;
  leaked_unearned_info: boolean;
  room_tension_delta: number;
  marcus_reaction: string;
  priya_reaction: string;
  theo_reaction: string;
  covers_leadership_date: boolean;
  covers_range_not_promise: boolean;
  covers_theo_role: boolean;
  priya_stance: Stance;
  marcus_stance: Stance;
  theo_stance: Stance;
  resolved: boolean;
}

export type Stance = "resistant" | "warming" | "on_board";

// `event` marks a line the client reacts to: "dana_left" drops Dana's tile
// and delivers her DM. "your_intro" pauses the call for the player's intro:
// Thimble suggests the line's text, and the call carries on once it's sent.
export const ZOOM_OPENING_SCRIPT: { speaker: string; text: string; event?: "dana_left" | "your_intro" | "thimble_takeover" }[] = [
  { speaker: "Priya", text: "Okay, it looks like everyone's here. We've got someone new today, so let's do quick intros first. I'm Priya, project manager and scrum master. I run our sprints and keep the roadmap on track. Marcus, you're up." },
  { speaker: "Marcus", text: "Hi, I'm Marcus, lead engineer. I look after the architecture and most of the code reviews. Theo?" },
  { speaker: "Theo", text: "Hey, I'm Theo, backend engineer. Mostly APIs and the database. Dana, over to you." },
  { speaker: "Dana", text: "Hi all, I'm Dana, product lead. I'm just observing today, so carry on as normal." },
  { speaker: "Priya", text: "Thanks, Dana. And last, our new project lead." },
  { speaker: "You", text: "Hi everyone, I'm the new project lead. It's my first week, so today I'm mostly here to get to know you all and the Q4 roadmap, and help out where I can.", event: "your_intro" },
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
  { speaker: "Thimble", text: "While Marcus and Theo talk about that feature, let's talk about how this meeting is going.", event: "thimble_takeover" },
  { speaker: "Thimble", text: "What do you think is going on?" },
];

// Background chatter that starts once Thimble takes over the stage. Marcus and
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
