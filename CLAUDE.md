# Platform 3

A personal departure board: a local Node server that calls National Rail (Darwin, via the
Rail Data Marketplace), plus a static page in `public/`. There are no dependencies and no
build step. Plain ES modules only.

## Commands
- `npm test`: all tests (Node's built-in runner). Run them after every change.
- `npm run mock`: the full app with fake data from `mock.mjs`. Use this for anything you
  run yourself; never use the live API.
- `npm start`: live data. Only the user runs this, because it loads their API key.

## Hard rules
- **Never read, print or ask for secrets**: `.env`, `.env.*` (except `.env.example`),
  Keychain, or anything holding `RDM_API_KEY`. To check live behaviour, ask the user to
  run a command and paste the output.
- **No real National Rail data in the repo.** Tests use the invented
  `test/fixtures/sample-board.json`. Real captures go in the git-ignored `/fixtures/`. You
  may read them, but never copy them into committed files.
- **No personal data in committed files.** The user's real stations live only in the
  git-ignored `config.local.js`, and their Pi's address only in `deploy.local.env`. Examples use Brighton/London Bridge/Victoria (config) or
  the fictional stations in the test fixture.
- **No dependencies or build tools** unless the user asks for them.
- **Hosting stays local** (no Cloudflare, no GitHub Pages) unless the user brings it up.

## Layout
- `server.mjs`: HTTP, Darwin requests and the 30s cache (concurrent callers share one request).
- `lib.mjs`: pure logic (route grouping, merging, sorting, cancellations, notices, the host
  check). Put new logic here and test it.
- `public/reasons.js`: maps reason text to short tags. Order matters (first match wins),
  and use word boundaries: "service" contains "ice".
- `Containerfile`, `deploy/`: runs it on the user's Raspberry Pi (rootless Podman + a systemd user service).
  The image is built on the laptop; treat the Pi as production (it only runs the image).
  Only the user runs `deploy.sh`. New top-level runtime files must be added to `Containerfile` and `.containerignore`.
- `config.example.js`: committed example. `config.local.js`: the user's routes (git-ignored).

## Darwin facts (verified against live responses)
- `GetDepBoardWithDetails` filters by **one** destination (`filterCrs`), so a panel with
  several targets makes one request per target and then merges them.
- `serviceID` is always present and unique: use it to remove duplicates.
- **Cancellation:** a train cancelled before your stop still shows `etd: "On time"`. Check
  `filterLocationCancelled`, plus `isCancelled` and `et` on the calling point. Reasons can
  be on the calling point too.
- `nrccMessages[].Value` is HTML with entities (`&nbsp;`) and links. Use `parseNotice`.
- A missing `platform` is normal for later trains.
- Times are UK local "HH:MM". Use `minutesFromNow`, which wraps midnight in both directions.
- An empty board (no `trainServices`) is normal: some routes only run at peak times.
  Don't suggest removing a route because one capture came back empty.

## Security (each item has a test in test/server.test.mjs)
- The server binds `127.0.0.1` by default; `HOST=0.0.0.0` opens it to the LAN.
- The host check rejects names other than localhost, IP addresses and `ALLOWED_HOSTS`
  (DNS rebinding).
- Errors sent to the browser are generic; details go to the terminal only.
- A strict CSP and `frame-ancestors 'none'` are set. Keep the page free of inline scripts
  and styles.
- All Darwin text is escaped with `esc()` before display. Only `https` links are kept.

## UI conventions
- Colours mean something: amber = trains, sky blue (`--target`) = the user's own stations,
  green = on time, red = problems. Reasons and notices start collapsed behind ⚠, with
  notices opening automatically when nothing in a panel is running.
- Each tab shows one panel per departure station, sorted by **expected** departure.

## Checking UI changes
- Take screenshots with headless Chrome pointed **directly** at `http://localhost:<port>`.
  Pages embedded in iframes stay blank (`frame-ancestors 'none'`).
- Headless Chrome's minimum window width is 500px, and the old trick of a narrow iframe no
  longer works. To check a phone layout, emulate a device (e.g. over the Chrome DevTools
  Protocol), or accept the 500px view.
- Throwaway test pages under `public/` must put their JS in a separate file, because the
  CSP blocks inline `<script>`. Delete them afterwards.

## User preferences
- Explain security and networking in plain language, in the README where relevant;
  the user isn't a web-security specialist.
- Keep the README short and focused on what users need. Implementation detail belongs in
  code comments or this file.
