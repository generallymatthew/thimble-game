# Thimble game: status

Last updated: 8 December 2026

## What the game is

You play a new project lead in your first meeting with your team. Thimble, an
AI meeting assistant only you can see, helps you get through the meeting. The
team argues over whether story points should map to days, the room goes quiet,
and it's on you to step in and help them work it out.

It's a hands-on demo of the real Thimble app, so people can see how Thimble
works without bringing their own conflict to it.

## How to run it locally

- Client (React + Vite): `cd client && npm run dev`, then open http://localhost:5173
- Server (Express on tsx watch, Vertex AI and Google TTS): `cd server && npm run dev`,
  listening on http://localhost:8787
- The server needs `GCP_PROJECT_ID` and `GCP_LOCATION` set, plus Google Cloud
  credentials on the machine.
- To play on your phone over home Wi-Fi: start the server as above, start the
  client with `cd client && npm run dev -- --host`, and open the "Network"
  address Vite prints (like http://192.168.1.20:5173) on the phone. The
  client calls the server at the same address on port 8787. If the Mac asks
  whether node may accept incoming connections, allow it.

## The meeting, as it plays now

1. **Waiting room.** Meeting info sits in the left column. Thimble's welcome
   fills the right column: who Thimble is, the goal of the meeting (listen
   while the team walks through the Q4 roadmap), that your manager Dana is
   there only to observe and will want an update afterwards, and that the
   chat is private. On mobile the Thimble chat floats over the meeting info.
2. **Joining.** A 3.5 second pause after you join, then Priya (Project
   Manager / Scrum Master) starts.
3. **Intros.** Priya, Marcus, Theo and Dana introduce themselves in turn, each
   handing over to the next. Priya then calls on you. The call pauses, Thimble
   suggests an intro you can edit or rewrite, and "Send to the call" shows
   your words as your caption.
4. **The argument.** Priya raises saved filters on the reports dashboard and
   asks Theo for story points. Theo says two, Priya turns that into two days,
   Marcus pushes back that points are a relative size, not time.
5. **Dana leaves.** She says she has to jump to another call. Her message then
   appears under her row in the People list: you're the project lead, step in
   and help the team, and update her once the meeting's over.
6. **The quiet room.** Thimble takes over the stage and asks what you think
   is going on, while Marcus and Theo chat in the background about a database
   schema migration only they care about (shown in a strip under Thimble).
   "Speak to the room" unmutes you; the side chat stops as soon as you speak.
   The judge reads the whole call, and the team agrees once your plan gives
   Priya something for leadership by a set time, frames it as a forecast, and
   gives Theo a part.
7. **Leave and update Dana.** Once the team agrees, Thimble suggests leaving.
   Leave ends the call and opens Dana's thread, which now takes replies. Dana
   (Vertex AI, `/api/zoom/:id/dana-update`) checks your update against the
   transcript: she asks for detail if it's vague and questions claims the
   transcript doesn't show. If you leave before Dana does, her thread opens
   with a different message (no "sorry to drop off"), and her replies know
   you left first. Once she has the picture, or after three
   messages, the stage shows "Game complete" with your mission, Try the
   real Thimble (withthimble.com, new tab) and Play again.

The full flow, every scripted line and screenshots of each screen are in
`GAME_FLOW.md` (images in `docs/screens/`).

## Call layout

- Top bar: call controls on the left (Raise, Voices, Mic, Leave), panel tabs
  on the right (People, Chat, Transcript). The divider lines up with the
  panel's border.
- The stage shows only the person speaking, with their name, role and a
  centred caption. Thimble's button floats in the corner of the stage, and its
  messages peek out to the left of it.
- The People panel starts with **Your mission**, the home screen's four
  goals, with the one you're on marked and the ones behind you muted. A goal
  is behind you once you send your intro; send your first message to the room
  after Dana leaves; the judge marks the team as agreed; and Dana has the
  picture, or you've sent her three messages. No grades during the call.
- **Graded debrief.** At Game complete the server grades how well you did
  each goal (`/api/zoom/:id/debrief`, prompt in
  `server/src/prompts/missionDebrief.ts`): Strong, Solid, Getting there, or
  Not yet, each with one line on why. It grades from what the judge recorded
  on each of your messages (naming the real problem, blame, facts you hadn't
  learned, tension, the three parts of the plan, everyone's stance), your
  intro, the transcript and your messages to Dana. The server caps levels:
  if the team didn't agree, Help the team agree can't go above Getting there,
  and blame or invented facts cap Step in and Help the team agree at Solid.
- The right-hand panel opens on People. Thimble is listed as the AI meeting
  assistant. Private threads open in the panel, styled like the group chat,
  and can be minimised to a bar under the participant list or closed.

## Not done yet

- **Story rewrite not yet played through.** On 8 December 2026 the private
  chats with Priya, Marcus and Theo, Thimble's prompt (which now also sees the
  call transcript), the PLAT-4521 ticket, the recording (now "Last sprint
  review") and the Who's who page were moved to the story points story.
  Typechecks pass, but none of it has been tried in a running game yet.
- **The retro scene** still uses the old call layout.
- **Unused styles:** `.message-toast` and `.onboarding-rules` in `App.css`.

## Goal: host at game.withthimble.com

Each product gets a subdomain that reads as a phrase with the domain:

- **game.withthimble.com**: this game.
- **talk.withthimble.com** and **manage.withthimble.com**: the real Thimble
  app that this game emulates.

The game is the way to try Thimble out: people see how it helps in a tense
meeting without having to bring a real conflict of their own to the app.

Deploy setup, following the Mend project's pattern (Render, DNS at Porkbun):

**Done in the repo**

- `Dockerfile` builds the client and server into one container. The server
  delivers both the game's pages and its `/api`, so they share one address.
- `render.yaml` defines a `thimble-game` web service on `main`.
- The client calls the API at its own address in production
  (`http://localhost:8787` in dev; `VITE_API_BASE` overrides both).
- Per-visitor rate limits on the API (`server/src/rateLimit.ts`), a cap of
  2,000 sessions in memory, and a "Too many visits" message on the Join
  button when the limit is hit.
- Live at https://game.withthimble.com (Render service `thimble-game`, also
  at `thimble-game.onrender.com`). Checked on 5 December 2026: pages, a new
  session, a Thimble reply from Vertex AI and a TTS voice all work.

**How it's set up (in your accounts)**

- **Google key.** A service account with the Vertex AI User role. Its JSON
  key is uploaded to Render as the Secret File `gcp-key.json`; a local copy
  is at `~/.secrets/thimble-game-render.json`. Never commit it
  (`*gcp-key*.json` is in `.gitignore`).
- **Render.** Created from the Blueprint (`render.yaml`), with
  `GCP_PROJECT_ID` set in the service's Environment. Pushing to `main`
  redeploys.
- **Subdomain.** `game.withthimble.com` is a Render custom domain, with a
  Porkbun CNAME (`game` to `thimble-game.onrender.com`). Render handles the
  HTTPS certificate.

Game sessions live in memory, so the service must stay one instance, and a
redeploy ends any game in progress.
