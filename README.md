# The Traitors: A Christmas Special

A family game of murder and lies for Christmas night, run from the TV. It follows the shape of
the BBC show: Faithful and Traitors, missions that build a prize pot, a round table every day,
murders every night and a Final where the survivors decide whether to end the game.

- **The TV** (`/display`) runs the show: the castle titles, the rules, missions, the round table
  with chalk slates and a live count, the banishment reveal, breakfast, the Final and the credits.
- **The facilitator's phone** (`/admin`) drives it. One big button moves the game on, and every
  secret (who the Traitors are, who they murder, who holds the Shield) is entered there and never
  shown on the TV until it should be.
- **The castle** is the house you play in: Fordyce Castle by default, drawn at night on the TV,
  with your own photos of each room graded for the night behind the screens they belong to.
- **The printed kit** (`/print`): Shield and Dagger tokens, place cards and a pocket guide.
- **The theme**: an original piece made in the browser (strings, timpani, sleigh bells), or a
  track you upload, at the title and the credits.
- **The host** (optional) speaks every step in a cloned voice through ElevenLabs, with a picture
  of the host in a gold cameo on screen.

Built for about 20 people in one room. Anyone not playing can watch. It runs in roughly 45 to
55 minutes with three days and a Final, and the Plan tab shows a live estimate for your numbers.

**Running the night:** read [docs/NIGHT.md](docs/NIGHT.md), which has the kit list, the run sheet
with timings and what the facilitator does at each step.

## The game in brief

| | |
|---|---|
| **Players** | At least 4; made for around 20. About one Traitor for every six players (3 for 18). |
| **Selection** | Blindfolds on. The facilitator taps the Traitors on the shoulder and enters them on the phone. The Traitors look up and see each other. |
| **Each day** | Breakfast (who was murdered), a mission, then the round table. |
| **Missions** | Quiz, memory banquet or a hidden-object hunt, run on the TV. Each adds gold coins (chocolate coins in the room) to the pot. Some win the Shield or the Dagger. |
| **Round table** | Two minutes of talk, everyone writes a name on a slate, slates are read one at a time and counted on the TV. Most votes is banished and the TV reveals their role. Ties go to a revote between the tied players, then to lots. |
| **Each night** | Blindfolds on. The Traitors look up and point at a victim; the facilitator enters it. |
| **Twists** | The **Shield** protects its holder from one murder. The **Dagger** doubles one round-table vote. On a chosen night the Traitors **murder twice**. |
| **The Final** | After the last round table, the survivors write End or Banish. Everyone must agree to end (or a majority, if you prefer). Then everyone reveals. If any Traitor is left, the Traitors take the whole pot. |

Everything is editable on the phone: the number of Traitors and days, which mission runs on which
day, the quiz questions, timers, the pot and every line the host says.

## Local development

Needs Node 22.18 or later.

```bash
npm install
npm run dev          # API on :8080, Vite on :5173
```

Open <http://localhost:5173/display> for the TV and <http://localhost:5173/admin> for the phone.
The local password is `traitors`. State lives in `.data/` (delete it to start fresh).

```bash
npm test             # engine and API tests
npm run typecheck
npm run build && npm start    # production build served on :8080
```

### Layout

```
server/engine.ts     the game: phases, steps, rules and what the TV may see (pure functions)
server/app.ts        HTTP API, live updates (SSE), undo, photos and the host voice
server/host.ts       the host's script and the ElevenLabs calls
server/store/        local JSON files, or Firestore + Cloud Storage in production
shared/              types, preset missions and the rules cards, used by both sides
web/src/display/     the TV
web/src/admin/       the facilitator's phone
web/src/print/       the printed kit
deploy/              Cloud Run deployment
```

The server keeps the game in memory and saves every change. One "Next" press moves one step; the
undo button on the phone steps back through the last 15 changes.

## Deploying

It runs as its own Cloud Run service, `traitors`, in the `race-night-app` project next to Race
Night. It shares the project's Firestore database (its documents live in `tr_state`, which Race
Night never touches) and has its own media bucket, service accounts and secrets.

```bash
./deploy/deploy.sh                           # first time: sets everything up, then deploys
ADMIN_PASSWORD='something' ./deploy/deploy.sh  # set or change the facilitator password
```

The script prints the TV and admin URLs and how to read the password. On the night, keep one
instance warm so the TV never waits for a cold start, and put it back afterwards:

```bash
gcloud run services update traitors --region europe-west2 --project race-night-app --min-instances 1
gcloud run services update traitors --region europe-west2 --project race-night-app --min-instances 0
```

To deploy automatically on every merge to `main`, run `./deploy/setup-github.sh` once. It adds a
Workload Identity provider that trusts only this repository's `main` branch, so no keys are stored
in GitHub. Until then the CI workflow only typechecks, tests and builds.

## The host voice (ElevenLabs)

Everything works without it: the phone shows each line under "Say" for the facilitator to read
out. To have the TV speak:

1. Clone the voice in ElevenLabs (Voices, then Instant Voice Clone, with a minute or two of clean
   recording).
2. On the phone, open **Host**, paste an ElevenLabs API key and press **Save**. The key is kept on
   the server (in Firestore) and is never sent to the TV or back to the phone.
3. **Load voices**, choose the clone and a model. Eleven v3 understands the delivery tags in the
   script (`[whispers]`, `[pause]`, `[dramatically]`); other models read the line without them.
4. Upload the host's picture. It appears in a gold cameo while the host speaks.
5. Switch the host on, then press **Make all audio** a day or two before. Every line, including
   each player's name lines, is generated once and cached, so nothing waits on the night and the
   same line never costs twice. Lines not made in advance are generated just ahead of time during
   play.

Rewrite any line under **The script**. Words in braces such as `{name}` and `{pot}` are filled in
during the game. **Say something now** speaks a one-off line, handy for heckling.

Generating audio uses ElevenLabs credits. A full set for 18 players is about 145 clips and
13,000 characters, so check your plan's allowance before pressing Make all audio.

## The castle and the theme

**Plan → The castle** names the house (shown on the TV, the printed kit and in the host's lines
as `{castle}`) and takes a photo for each of six rooms. Photos are stored with the player photos
(Cloud Storage in production), never in the repository, and the TV grades them in the browser,
so any daytime photo works. Rooms without a photo fall back to the drawn house.

The built-in theme is original, synthesised live in the browser, so there is nothing to license.
The BBC theme is not included: it is copyrighted. If you own a copy of a track you want, upload it
under **Host → Theme music** (MP3, M4A, OGG or WAV, up to 20 MB); it plays in place of the
built-in one. Uploaded music is only played back on your TV, never published.
