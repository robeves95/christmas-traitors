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
- **The host** (optional) speaks every step in a cloned voice, made ahead in ElevenLabs, and
  appears on screen, lip-synced, for the big moments.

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

The app lives at **https://traitors.fordycechristmas.app** (TV: `/display`, facilitator: `/admin`). The script maps that
address and adds its DNS record; the service runs in `europe-west1` because Cloud Run cannot attach a custom
domain in London. The script prints the addresses and how to read the password. On the night, keep one
instance warm so the TV never waits for a cold start, and put it back afterwards:

```bash
gcloud run services update traitors --region europe-west1 --project race-night-app --min-instances 1
gcloud run services update traitors --region europe-west1 --project race-night-app --min-instances 0
```

To deploy automatically on every merge to `main`, run `./deploy/setup-github.sh` once. It adds a
Workload Identity provider that trusts only this repository's `main` branch, so no keys are stored
in GitHub. Until then the CI workflow only typechecks, tests and builds.

## The host (ElevenLabs)

Everything works without it: the phone shows each line under "Say" for the facilitator to read
out. With it, the TV speaks every step in the host's cloned voice, and for the big moments (the
welcome, the selection, each murder and banishment, the missions, the endgame and the finale) the
host appears on screen, cut out and rising from the bottom-right corner, lip-synced to the line.

### Pre-made clips (what we use)

Every line is made ahead, so the night needs no API key and nothing waits on a network call:

1. **The script is fixed.** Lines that would name a player or a number (who was murdered, who was
   banished, the pot) are written without them: the TV shows the name, photo and pot at the same
   moment. So one clip serves every player, and **Host → The host's clips** lists exactly 104
   lines for the default plan, about 25 of them big moments.
2. **Voice:** each line is generated once in ElevenLabs with the cloned voice (Eleven v4, which
   understands the `[whispers]`, `[pause]` and `[dramatically]` tags).
3. **Video (big moments only):** the host's photo is placed on chroma green (`#00B140`) and
   animated with HeyGen Avatar 6 Turbo at 1080p from the line's audio. The green is keyed out
   locally, which is free, unlike a background-removal model:

   ```sh
   ffmpeg -i in.mp4 -vf "chromakey=0x00AF3F:0.13:0.06,despill=type=green:mix=0.6:expand=0.05,scale=816:-2,format=yuva420p" \
     -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 34 -row-mt 1 -deadline good -cpu-used 4 -auto-alt-ref 0 \
     -c:a libopus -b:a 128k out.webm
   ```

   That gives a transparent WebM with the host's voice, about 0.2 MB a second.
4. **Upload:** on **Host → The host's clips**, each line has *Upload voice* and *Upload video*
   (WebM for a cut-out; an MP4 shows in a gold frame instead). A clip is matched to its line by the
   line's exact words. A new voice drops that line's video, because it would no longer lip-sync.
5. Upload the host's picture (a head-and-shoulders cut-out works best). It shows in a gold cameo
   while a line with no video plays.
6. Switch the host on. The TV fetches all the videos into memory once it is started, so each big
   moment starts instantly.

Costs on the night we made them: about 0.5 credits a character for the voice (around 6,000 for
the whole script) and about 310 credits a second for the lip-sync (around 80,000 for four minutes
of big moments). **Rewriting a line, renaming the house or changing the number of Traitors changes
the words, so the affected clips stop matching and need making again.**

### Live voice (optional)

With an API key and a voice under **Live voice**, any line that has no clip (a rewritten one, or
**Say something now**) is generated on the fly, just ahead of time. **Make live audio ahead**
makes those in advance. The key is kept on the server (in Firestore) and is never sent to the TV
or back to the phone.

## The castle and the theme

**Plan → The castle** names the house (shown on the TV, the printed kit and in the host's lines
as `{castle}`) and takes a photo for each of six rooms. Photos are stored with the player photos
(Cloud Storage in production), never in the repository, and the TV grades them in the browser,
so any daytime photo works. Rooms without a photo fall back to the drawn house.

The built-in theme is original, synthesised live in the browser, so there is nothing to license.
The BBC theme is not included: it is copyrighted. If you own a copy of a track you want, upload it
under **Host → Theme music** (MP3, M4A, OGG or WAV, up to 20 MB); it plays in place of the
built-in one. Uploaded music is only played back on your TV, never published.
