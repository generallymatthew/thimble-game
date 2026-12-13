# Thimble game: flow and script

Last updated: 6 December 2026

This is the game as it plays now, screen by screen, with every scripted line.
Lines written by the AI at play time are described by the rules they follow,
not quoted, since they change every game.

Screenshots of every screen are in `docs/screens/` and shown in each step
below. They were taken on the local build at 1280×800 (mobile at 375×812).
The judge's "Last read" box under the transcript only shows with `?debug` in
the address; players never see it.

Where the script lives in the code:

- Home screen, waiting room, Thimble's lines, Dana's message, end cards:
  `client/src/App.tsx`
- The call script and side chat, plus the judge's rules:
  `server/src/prompts/zoomJudge.ts`
- Dana's replies after the meeting: `server/src/prompts/danaUpdate.ts`

## The flow at a glance

1. Home screen: what the game is, your mission, the team. **Start game**.
2. Waiting room: Thimble types in its welcome. **Join meeting**.
3. Intros: Priya, Marcus, Theo and Dana introduce themselves. Your turn: send
   Thimble's suggested intro.
4. The argument: story points vs days.
5. Dana leaves and messages you. The room goes quiet. Thimble takes over the
   stage to talk with you while Marcus and Theo drift into a side chat.
6. You step in: unmute and type to the room. The team reacts (AI).
7. The team agrees (AI judge decides). Thimble suggests leaving.
8. Leave: Dana's thread opens. You update her (AI replies).
9. Game complete. **Play again**.

## 1. Home screen

- Logo: "Game with" in small text over the Thimble wordmark, left-aligned
- Level label: Level 1 · Your first meeting
- Headline: **Get your new team through a tense meeting**
- Intro: You're the new project lead, sitting in on the team's Q4 roadmap
  review to get to know them. The team can't agree on whether story points
  mean days, your manager drops off the call, and the room goes quiet. When it
  stalls, it's up to you to help them get unstuck.

**Your mission** (graded at the end; see below)

- Introduce yourself to the team
- Step in when the room goes quiet
- Help the team agree on a way forward
- Tell Dana how it went

During the call the list sits at the top of the People panel under "Your
mission", with the goal you're on marked and the ones behind you muted. A goal
is behind you once you send your intro; send your first message to the room
after Dana leaves; the judge marks the team as agreed; Dana has the picture,
or you've sent her three messages. There are no grades until the end.

How each goal is graded at Game complete (Strong, Solid or Getting there, or
Not yet if you didn't get to it, each with one line on why):

| Goal | Strong | Solid | Getting there |
|---|---|---|---|
| Introduce yourself | Your own words, a peer there to listen and help | Clear and friendly, or Thimble's suggestion unchanged | Takes charge, judges the team, or says little |
| Step in | First lines name the real problem, side with no one, draw Theo in | Calm and constructive but generic, or leaves someone out | Takes a side, blames, lectures, or uses facts you hadn't learned |
| Help the team agree | All three parts of the plan, all three on board, no blame, about four messages or fewer | Agreed, but slowly or after a misstep | The team didn't agree |
| Tell Dana | Matches the call, who does what by when, honest about what's open | Accurate, but Dana had to dig | Vague, or claims the transcript doesn't show |

**The team**

| Name | Role |
|---|---|
| Priya | Project Manager / Scrum Master |
| Marcus | Lead Engineer |
| Theo | Backend Engineer |
| Dana | Product Lead |
| Thimble | Your AI sidekick. Only you can see it. |

Button: **Start game**. Under it: "A hands-on demo of Thimble, the AI meeting
assistant. No sign-up needed."

![Home screen](docs/screens/01-home.jpg)

On mobile:

![Home screen on mobile](docs/screens/m01-home-mobile.jpg)

## 2. Waiting room

Left column: your camera preview (mic and voices toggles), then:

- Ready to join?
- **Team Sync: Q4 Roadmap Review**
- Agenda: review the Q4 roadmap
- Dana, Priya, Marcus and Theo are in the call, with Thimble, your AI meeting
  assistant
- Mic off · Voices off, captions always on
- Button: **Join meeting** (or "Connecting…", "Too many visits right now. Try
  again in a few minutes.", "Can't reach the game right now. Try again later.")

Right column: Thimble's chat. Its welcome types in one message at a time,
with typing dots before each:

> **Thimble:** Hi, I'm Thimble. Welcome to the team! I'm here to help you navigate meetings
> while you get up to speed.

> **Thimble:** This is your first meeting with your new team. You're the new project lead,
> joining as a peer while Priya, Marcus and Theo review the Q4 roadmap. Get to
> know them, and if the discussion stalls, step in and help them get unstuck.

> **Thimble:** Your manager, Dana, will be in the meeting too, but only as an observer. Be
> ready to update her afterwards with your thoughts on how it went.

> **Thimble:** If anything comes up that you want to think through, just ask me. Only you
> can see what we say here.

![Waiting room while Thimble types](docs/screens/02-waiting-room-thimble-typing.jpg)

![Waiting room with Thimble's full welcome](docs/screens/03-waiting-room-welcome.jpg)

On mobile, Thimble's chat covers the meeting info until you close it:

![Waiting room on mobile with Thimble open](docs/screens/m02-waiting-room-mobile-thimble.jpg)
![Waiting room on mobile with Thimble closed](docs/screens/m03-waiting-room-mobile.jpg)

## 3. Intros

After you join there's a 3.5 second pause, then the call starts. Each line
shows as a caption with the speaker on stage (spoken aloud if voices are on).

> **Priya:** Okay, it looks like everyone's here. We've got someone new today,
> so let's do quick intros first. I'm Priya, project manager and scrum master.
> I run our sprints and keep the roadmap on track. Marcus, you're up.
>
> **Marcus:** Hi, I'm Marcus, lead engineer. I look after the architecture and
> most of the code reviews. Theo?
>
> **Theo:** Hey, I'm Theo, backend engineer. Mostly APIs and the database.
> Dana, over to you.
>
> **Dana:** Hi all, I'm Dana, product lead. I'm just observing today, so carry
> on as normal.
>
> **Priya:** Thanks, Dana. And last, our new project lead.

![Just joined: the quiet pause](docs/screens/04-call-joined.jpg)

![Priya speaking during intros](docs/screens/05-call-intros-speaker.jpg)

Captions look like a video call's: white Roboto on a dark box that hugs each
line, along the bottom of the stage. Words roll in as the line is said, and
only the last three lines show. On mobile the speaker shrinks to the top of
the stage and Thimble's button moves to the top-right corner:

![The call on mobile with rolling captions](docs/screens/m04-call-mobile.jpg)

**Your turn.** The call pauses. The stage reads "Everyone is waiting for your
intro." Thimble's chat opens:

> **Thimble (private):** It's your turn to introduce yourself. Here's an
> intro you could use. Change it to sound like you, then Send to the call
> and the team hears it.

Below it, a "Suggested intro · edit it if you like · the whole team will hear
this" card: the intro in a box you can edit, and a **Send to the call**
button. Thimble's own reply box is separate: "Ask
privately…" with an **Ask Thimble** button. When
you send it, it plays as your caption:

> **You:** Hi everyone, I'm the new project lead. It's my first week, so today
> I'm mostly here to get to know you all and the Q4 roadmap, and help out where
> I can.

![Thimble suggests your intro](docs/screens/06-your-intro-suggestion.jpg)

![Your intro as a caption](docs/screens/07-your-intro-caption.jpg)

## 4. The argument

> **Priya:** Welcome aboard! Okay, let's get started. Today's goal is to review
> the Q4 roadmap.
>
> **Priya:** First topic: saved filters on the reports dashboard, so customers
> don't have to rebuild their filters every visit. Theo, how many story points
> do you think that is?
>
> **Theo:** Probably a two. Maybe a three if the reporting code fights back.
>
> **Priya:** Great, let's call it two. Two points means about two days to
> build, so I'll pencil it in for Wednesday.
>
> **Marcus:** Hang on. Story points aren't days. They measure how big a story
> is compared to our other stories. They're a relative size, not a time
> estimate.
>
> **Priya:** Leadership asks me for dates, Marcus, not relative sizes. If points
> don't turn into time, what am I supposed to give them?
>
> **Marcus:** Not a deadline built on Theo's gut call about code none of us has
> opened yet.

![The argument: Priya asks for story points](docs/screens/08-argument.jpg)

## 5. Dana leaves and the room goes quiet

> **Dana:** Sorry, everyone, I have to jump to another call. Keep going without
> me.
>
> *Dana left the meeting.*
>
> **Theo:** [camera off, no response]

Dana moves to "Left the meeting" in the People list, marked "sent you a
message", with a preview and an Open link. Her private thread:

> **Dana:** hey, sorry to drop off. that's the tension I wanted you to see.
> Priya wants dates, Marcus won't turn points into days, and Theo's gone quiet.
>
> **Dana:** you're the project lead now, so I need you to step in and help the
> team work through this. message me once the meeting's over and let me know
> how it got resolved.

If you leave the call before Dana does, she never drops off, so her thread
opens with this instead:

> **Dana:** hey, saw you left the call before the team wrapped up. how do you
> think it went? let me know where things stand on points and dates.

Until you leave the call, her thread's footer says: "Dana is in another
meeting. Message her once you've left the call."

**Thimble takes over the stage.** Thimble's chat fills the speaker area
(only you can see it). A dark strip along the bottom shows the call's live
line, so you can see the side chat carrying on, and a **Speak to the room**
button. Thimble types in:

> **Thimble (private):** While Marcus and Theo talk about that feature, let's
> talk about how this meeting is going.
>
> **Thimble (private):** What do you think is going on?

You can answer in the chat (Thimble's replies come from the AI), close the
takeover with ×, or press **Speak to the room**, which closes it, unmutes you
and opens the Transcript tab with its "Say something to the room…" box.
Speaking to the room or leaving the call also closes it.

![Dana left the meeting](docs/screens/09-dana-left.jpg)

![Thimble takes over the stage during the side chat](docs/screens/10-thimble-takeover.jpg)

![You answer Thimble and it types a reply](docs/screens/11-takeover-thimble-typing.jpg)

![Thimble replies in the takeover](docs/screens/12-takeover-thimble-replies.jpg)

**Side chat.** While Thimble talks with you, Marcus and Theo drift into a
database migration only they care about. It shows in the takeover's bottom
strip and the transcript, stops the moment you speak, and the judge never
sees it.

> **Marcus:** Theo, while we're all here. The billing API wants invoice IDs as
> UUIDs. Ours are still bigints.
>
> **Theo:** Yeah, I saw. And it's the primary key on the export table.
>
> **Marcus:** Add a uuid column next to it, backfill, then swap the key over?
>
> **Theo:** Backfill's fine. It's the foreign keys on line_items that worry me.
>
> **Marcus:** That table's what, seven hundred million rows? We'd batch it
> overnight.
>
> **Theo:** Fifty thousand a batch, maybe. Keeps replication lag down.
>
> **Marcus:** And a trigger to fill the uuid on new inserts while it runs.
>
> **Theo:** Or just default the column to gen_random_uuid(). Fewer moving parts.
>
> **Marcus:** Does that work on Postgres 12 without the extension?
>
> **Theo:** Thirteen does. I think the replica's still on twelve.
>
> **Marcus:** Of course it is.
>
> **Theo:** I'll check the version and write it up.

## 6 and 7. Stepping in (AI)

A "Speak to the room" box with a **Send to the call** button sits at the foot
of the call panel (People, Chat and Transcript tabs) from the moment you join.
During the scripted opening it reads "Listen in for now. You can speak once
the discussion opens up." Once Thimble takes over it opens up: typing in it
unmutes you. **Speak to the room** in the takeover, or Mic, also unmute you
and open the Transcript tab.

![Unmuted, with the Transcript tab open](docs/screens/13-speak-to-the-room.jpg) You can also ask Thimble privately at any time
(its replies come from the AI).

Each time you speak, the judge reads the whole call so far, plus its own notes
from earlier turns (which parts of the plan are covered, and whether each
person is resistant, warming or on board), and writes one spoken line each for
Marcus, Priya and Theo. The server keeps those notes and only lets them move
forward, so nobody denies something they already agreed to. Any stage
directions the model slips in (brackets, asterisks, "Priya sighs…") are
stripped before the line is shown.

The room's mood shows on the stage: a soft cool glow as the team relaxes, a
faint red edge if it gets tense. Thimble quietly notes when someone comes on
board ("Marcus sounds on board now."), or once, if a line raised the
temperature.

**What the judge knows (hidden from the player)**

- Priya: her VP asks her every Friday for delivery dates on the Q4 roadmap,
  and slipped dates land on her. She needs something she can stand behind.
- Marcus: on his last team, estimates became promises and missed "dates" were
  treated as engineers failing. He's against a guess becoming a commitment.
- Theo: he hasn't opened the reporting code, so "two" was a guess. He's quiet
  because he doesn't want to take sides in front of a new boss.

**How it scores your line**

- Calmer: acknowledging both sides, naming the real problem, drawing Theo in,
  proposing a concrete next step. A line that names the real problem, or that
  resolves the call, never raises tension (the server flips it if the model
  does).
- Tenser: blame, taking one side, invented facts, steamrolling.
- Reactions are spoken lines only (no stage directions), stay consistent with
  what each person already said, and stay on this story.

**When the team agrees (resolved).** Your plan has to cover all three:

1. Something concrete Priya can take to leadership, and when she'll have it.
2. It's shared as a range or forecast, not a promise, and points stay a
   measure of size.
3. Theo has a part in it, such as looking at the code before anyone commits.

If something's missing, the team pushes on it in their own voice (Priya asks
when, Marcus asks how the range won't become a deadline).

**Example from a test run** (the team's lines are written by the AI, so they
change every game):

> **You:** Can I jump in? I think you're both right. Priya needs something to
> tell leadership, and Marcus is right that points aren't days. Theo, could you
> take a day to look at the reporting code, and then give Priya a range instead
> of a single date?
>
> **Marcus:** A range works much better, as long as everyone understands it's an
> estimate and not a fixed commitment.
>
> **Priya:** I can work with a range, but when would I actually get that from
> Theo so I can update leadership?
>
> **Theo:** Yeah, I can definitely spend tomorrow morning digging into the
> reporting module to see what we're actually dealing with.
>
> **You:** So here's a proposal: we keep points as relative size for planning.
> Theo spikes the reporting code tomorrow, then by end of day Thursday gives
> Priya a best and worst case, and Priya takes that range to leadership by
> Friday as a forecast, not a promise. Does that work for everyone?
>
> **Marcus:** I'm on board with that. Calling it a forecast and giving Theo time
> to spike it first makes all the difference.
>
> **Priya:** Having a range by Thursday afternoon works perfectly for my updates.
> Thanks for laying that out.
>
> **Theo:** Sounds good to me. I'll dig into the reporting module first thing
> tomorrow and get those numbers to Priya by Thursday.
>
> *The call is resolved.*

![Priya pushes on when she'll get the range](docs/screens/14-team-reacts.jpg)

![The call is resolved and Thimble suggests leaving](docs/screens/15-call-resolved.jpg)

**Example of a line that makes it worse:**

> **You:** Marcus, you're being difficult. Priya's right, just give her the
> date.
>
> **Marcus:** I'm not being difficult, I'm trying to stop us promising things we
> haven't even scoped. If you want to put Wednesday down as a deadline, that's
> on you, but don't call it an engineering estimate.
>
> **Priya:** I don't want us fighting over this, but I do need a date for
> leadership. Wednesday is what I'm noting down unless someone can give me a
> real alternative.
>
> **Theo:** I mean, I really haven't looked at the reporting code yet. Wednesday
> might be fine or it might blow up completely.

Once resolved, Thimble says:

> **Thimble (private):** Nice work. The team has a way forward. Leave the call when you're ready,
> then update Dana.

## 8. Leave and update Dana (AI)

**Leave** ends the call (at any point, resolved or not). The call timer
freezes, the script and side chat stop, Dana's thread opens with a reply box ("Tell Dana how it went"), and
Thimble says:

> **Thimble (private):** The meeting's over. Dana asked for an update, so message her and tell her
> how it went. Say what the team agreed on, or what's still open.

The stage shows:

- Badge: You left the meeting
- **Update Dana**
- She asked to hear how it went. Tell her what the team agreed on, or what's
  still open.

**How Dana replies.** She reads the call transcript and replies like a busy,
supportive manager (casual, 1 to 3 short sentences):

- A vague update ("it went fine") always gets a follow-up question about what
  the team decided on points and dates.
- A claim the transcript doesn't support gets a gentle challenge.
- If the team didn't agree, she's encouraging and asks about next steps.
- She wraps up once she has a clear picture, or after your third message.

**Example from a test run** (Dana's lines are written by the AI):

> **You:** it went fine
>
> **Dana:** glad you survived the first one! what did the team end up landing
> on regarding points and dates?
>
> **You:** honestly it stalled. I'm going to meet Theo and Marcus tomorrow to
> agree how we turn points into a date range for Priya
>
> **Dana:** thanks for the honest update, bridging that gap with a range is a
> solid plan. you are handling a tricky dynamic really well for your first
> week, good luck with them tomorrow!

![You left the meeting: update Dana](docs/screens/16-left-update-dana.jpg)

![Dana is typing](docs/screens/17-dana-typing.jpg)

## 9. Game complete

When Dana wraps up, the thread footer reads "Dana's up to date." and the
stage shows a **Game complete** badge, your debrief (each goal with its grade
and a line on why; "Writing your debrief…" while it loads), **Try the real
Thimble** (opens withthimble.com in a new tab) and
**Play again** (reloads the game):

- Team agreed: **The team found a way forward**. "You stepped in when the room
  went quiet, the team landed on a plan, and Dana's up to date."
- Team didn't agree: **The meeting is over**. "The team didn't settle it this
  time, but Dana knows where things stand and what happens next."

![Game complete: the team found a way forward](docs/screens/18-game-complete-agreed.jpg)

![Game complete: the team did not agree (smaller, from an earlier run)](docs/screens/19-game-complete-not-agreed.jpg)

## Known gaps in the script

- Thimble's welcome and your suggested intro say you're there to listen; the
  home screen mission says to step in. Decide which framing to keep.
- The agenda line ("get the roadmap sprint back on track") doesn't match
  Priya's goal ("review the Q4 roadmap").
- Nothing tells the player to unmute to speak.
- The takeover says Marcus and Theo are talking about "that feature", but
  their side chat is a database migration.
- Theo is "[camera off, no response]", then chats in the side chat.
