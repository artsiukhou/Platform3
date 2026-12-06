# Platform 3

A station-style departure board for commuters with several stations to choose from. It shows one panel per
departure station, with trains to any of your target stations merged and sorted by time. When your usual train is
cancelled, you can see at a glance what's leaving the other stations instead.

There are two tabs: **To London**, and **Home** (the same routes in reverse).

## Setup

Requires Node 22.9+. There are no dependencies.

1. Get a free API key: register at <https://raildata.org.uk>, subscribe to the **Live Departure Board** product
   and copy its Consumer key.
2. `cp .env.example .env` and paste the key into `RDM_API_KEY=`.
3. `cp config.example.js config.local.js` and set your stations (see below). Without this you get a Brighton example.
4. `npm start`, then open <http://localhost:8787>. (`npm run mock` runs it with fake data and no key.)

## Configuring routes

In `config.local.js` (git-ignored):

```js
export const STATIONS = { BTN: "Brighton", LBG: "London Bridge", VIC: "Victoria" };

// [home station, London station]
export const ROUTES = [
  ["BTN", "LBG"],
  ["BTN", "VIC"],
];
```

Codes are 3-letter station codes; you'll find them in the station's nationalrail.co.uk URL. Routes from the same
station share one panel, and panels appear in the order of `ROUTES`.

## Using it on your phone

By default only this computer can open the board. To use it from your phone on the same Wi‑Fi:

1. Add `HOST=0.0.0.0` to `.env`. Avoid this on public Wi‑Fi.
2. On the phone, open `http://<computer-ip>:8787`. On a Mac, `ipconfig getifaddr en0` shows the IP.

**If you see "host not allowed":** the server only answers to `localhost`, IP addresses and the names in
`ALLOWED_HOSTS`. This stops malicious websites from reading your board through your browser (a "DNS rebinding"
attack). To open it under a name such as `my-macbook.local`, add that name to `.env`:

```sh
ALLOWED_HOSTS=my-macbook.local   # comma-separated, no http:// or port
```

The terminal logs the name of every refused request, so you can copy it from there.

## Running it on a Raspberry Pi

This keeps the board on all the time. It runs in a Podman container, so the Pi doesn't need Node. Your computer
builds the container and sends it to the Pi. Use a 64-bit Raspberry Pi OS, and install
[Podman](https://podman.io/docs/installation) on your computer too.

1. On the Pi, install Podman and allow the board to run when you're not logged in:
   ```sh
   sudo apt install podman uidmap slirp4netns
   sudo loginctl enable-linger $USER
   ```
2. On your computer, put your Pi's user and address in `deploy.local.env` (git-ignored), then deploy. The first run
   creates `~/platform3/.env` on the Pi.
   ```sh
   echo 'PI_HOST=<user>@<pi-address>' > deploy.local.env
   ./deploy/deploy.sh
   ```
3. On the Pi, run `nano ~/platform3/.env`, fill in `RDM_API_KEY` and set `ALLOWED_HOSTS` to
   the Pi's name if you want to open the board by name.
4. Run the deploy script again, then open `http://<pi-address>:8787`.

To update the app or your routes, run the script again. After editing `.env` on the Pi, run
`systemctl --user restart platform3` there. To see logs: `journalctl --user -u platform3 -f`.

Anyone on your home network can open the board. Don't forward the port on your router: that would put it on the
public internet.

## Data and licence

Train data comes from National Rail Enquiries (Darwin) through the Rail Data Marketplace, under the terms you accept
when subscribing. The page credits it in a footer (`public/index.html`); adjust the wording if your terms ask for
something specific. This repository contains no real National Rail data: the tests use invented data. Platform 3
is not affiliated with National Rail.

The code is released under the [MIT License](LICENSE). That covers the code only, not National Rail's data.

## Development

```sh
npm test       # tests
npm run mock   # app with fake data
```

Your API key stays in `.env` and is only used by the server, never sent to the browser. Don't commit real API
responses; save raw captures in `/fixtures/`, which is git-ignored.
