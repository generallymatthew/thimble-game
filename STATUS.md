# Thimble game: status

Last updated: 4 December 2026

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
   suggests an intro, and one tap on "Send to the call" shows it as your
   caption.
4. **The argument.** Priya raises saved filters on the reports dashboard and
   asks Theo for story points. Theo says two, Priya turns that into two days,
   Marcus pushes back that points are a relative size, not time.
5. **Dana leaves.** She says she has to jump to another call. Her message then
   appears under her row in the People list: you're the project lead, step in
   and help the team, and update her once the meeting's over.
6. **The quiet room.** Thimble flags that someone needs to say something.
   Meanwhile Marcus and Theo chat in the background about a database schema
   migration only they care about. That chat stops as soon as you speak.

## Call layout

- Top bar: call controls on the left (Raise, Voices, Mic, Leave), panel tabs
  on the right (People, Chat, Transcript). The divider lines up with the
  panel's border.
- The stage shows only the person speaking, with their name, role and a
  centred caption. Thimble's button floats in the corner of the stage, and its
  messages peek out to the left of it.
- The right-hand panel opens on People. Thimble is listed as the AI meeting
  assistant. Private threads open in the panel, styled like the group chat,
  and can be minimised to a bar under the participant list or closed.

## Not done yet

- **Story mismatch.** The NPC chat prompts, the judge's ground truth, the
  ticket, Monday's call recording and the Who's who page still tell the older
  hotfix story, not the story points one.
- **Scoring check.** Your intro is now part of the transcript the judge reads.
  Not yet checked whether that affects scoring.
- **Leave** still drops you on the Who's who page. What it should do is open.
- **Dana's thread** is read-only. Replying to her after the meeting is the
  intended update step and isn't built.
- **The retro scene** still uses the old call layout.
- **Unused styles:** `.message-toast` and `.onboarding-rules` in `App.css`.

## Goal: host at game.withthimble.com

Each product gets a subdomain that reads as a phrase with the domain:

- **game.withthimble.com**: this game.
- **talk.withthimble.com** and **manage.withthimble.com**: the real Thimble
  app that this game emulates.

The game is the way to try Thimble out: people see how it helps in a tense
meeting without having to bring a real conflict of their own to the app.

What's needed before the game can be served from its subdomain:

1. **Configurable API address.** The client hardcodes
   `http://localhost:8787` in `client/src/App.tsx`. It needs to read the API
   address from a build-time variable (for example `VITE_API_BASE`).
2. **Host the server.** It already uses Vertex AI and Google TTS, so Google
   Cloud Run is the natural fit: a container, `GCP_PROJECT_ID` and
   `GCP_LOCATION` set, and a service account with Vertex AI and TTS access in
   place of local credentials. Sessions are held in memory, so it should run as
   a single instance for now.
3. **Host the client.** `npm run build` produces static files that any static
   host can serve (Firebase Hosting, Cloudflare Pages, Netlify, or the same
   Cloud Run service).
4. **DNS.** Add a record for `game` on withthimble.com pointing at the host,
   and let the host issue the HTTPS certificate. The API can live at
   `game.withthimble.com/api` (one origin, no CORS setup) or at its own
   subdomain such as `api.withthimble.com`.
5. **Cost and abuse.** Every turn calls Vertex AI and TTS, so a public URL
   needs rate limiting, or a simple access gate while it's in testing.
