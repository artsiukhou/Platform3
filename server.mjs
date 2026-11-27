// Platform 3: local server. Serves public/ and proxies National Rail Darwin (via Rail Data Marketplace).
// Run: npm start (or `npm run mock` for fake data without an API key). Settings come from .env (see .env.example).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mockBoard } from "./mock.mjs";
import { panelsByOrigin, mergeBoards, isAllowedHost } from "./lib.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");

// --- Config: config.local.js (git-ignored, your stations) or config.example.js ---
const configFile = existsSync(path.join(ROOT, "config.local.js")) ? "config.local.js" : "config.example.js";
const { STATIONS, ROUTES, trainsPerRoute } = await import(`./${configFile}`);
const stationName = (crs) => STATIONS[crs] || crs;

const directions = {
  toLondon: panelsByOrigin(ROUTES),
  home: panelsByOrigin(ROUTES.map(([home, work]) => [work, home])),
};

const PORT = Number(process.env.PORT || 8787);
// 127.0.0.1 = this computer only. Set HOST=0.0.0.0 to reach it from your phone on the same network.
const HOST = process.env.HOST || "127.0.0.1";
const API_KEY = process.env.RDM_API_KEY || "";
const BASE_URL = process.env.RDM_BASE_URL || "https://api1.raildata.org.uk/1010-live-departure-board-dep1_2/LDBWS/api/20220120";
// Extra host names the page may be opened under (besides localhost and IP addresses), comma-separated.
// See "Opening it under a name" in the README.
const ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
const MOCK = process.env.MOCK === "1";
const CACHE_MS = 30_000;

if (!MOCK && !API_KEY) {
  console.warn("⚠  RDM_API_KEY not set (see .env.example). Use `npm run mock` to try with fake data.");
}

// --- Darwin fetch with a small in-memory cache (concurrent callers share one request) ---
const cache = new Map(); // key -> { at, promise }

function fetchBoard(origin, filterCrs) {
  const key = `${origin}|${filterCrs}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;

  const params = new URLSearchParams({ numRows: "10", timeWindow: "120", filterCrs, filterType: "to" });
  const promise = (
    MOCK
      ? Promise.resolve(mockBoard(origin, filterCrs, stationName))
      : fetch(`${BASE_URL}/GetDepBoardWithDetails/${origin}?${params}`, {
          headers: { "x-apikey": API_KEY, accept: "application/json" },
        }).then(async (r) => {
          if (!r.ok) {
            // Details go to the terminal only; the page just gets the status code.
            console.error(`National Rail ${r.status} for ${origin}->${filterCrs}: ${(await r.text()).slice(0, 300)}`);
            throw new Error(`National Rail error ${r.status}`);
          }
          return r.json();
        })
  ).catch((e) => {
    cache.delete(key); // don't cache failures
    throw e;
  });

  cache.set(key, { at: Date.now(), promise });
  return promise;
}

// One panel per departure station: one Darwin call per target (Darwin filters by a single
// station), then merged, de-duplicated and sorted (see mergeBoards in lib.mjs).
async function buildPanel({ from, to }) {
  const results = await Promise.allSettled(to.map((t) => fetchBoard(from, t)));
  const boards = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const errors = results.filter((r) => r.status === "rejected").map((r) => r.reason.message);
  return {
    from: stationName(from),
    to: to.map(stationName),
    ...mergeBoards(boards, to, { limit: trainsPerRoute, stationName }),
    errors,
  };
}

async function buildBoard(dir) {
  return { generatedAt: new Date().toISOString(), panels: await Promise.all(directions[dir].map(buildPanel)) };
}

// --- HTTP ---
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

// Sent with every response: only load this site's own files, never inside another site's frame,
// don't guess content types, don't tell other sites where links were clicked from.
const SECURITY_HEADERS = {
  "content-security-policy": "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function send(res, status, body, type = "application/json") {
  const json = type === "application/json";
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type, "cache-control": json ? "no-store" : "no-cache" });
  res.end(json ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  if (!isAllowedHost(req.headers.host, ALLOWED_HOSTS)) {
    console.warn(`Refused request for host "${req.headers.host}" (add it to ALLOWED_HOSTS if it's yours)`);
    return send(res, 403, "host not allowed", "text/plain");
  }
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/board") {
      const dir = url.searchParams.get("dir");
      if (!directions[dir]) return send(res, 400, { error: "dir must be one of: " + Object.keys(directions).join(", ") });
      return send(res, 200, await buildBoard(dir));
    }
    const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const file = path.join(PUBLIC, rel);
    if (rel.includes("\0") || !file.startsWith(PUBLIC + path.sep)) return send(res, 404, "not found", "text/plain");
    send(res, 200, await readFile(file), TYPES[path.extname(file)] || "application/octet-stream");
  } catch (e) {
    // URIError = malformed %-encoding in the path
    if (e instanceof URIError || e.code === "ENOENT" || e.code === "EISDIR") return send(res, 404, "not found", "text/plain");
    console.error(e); // details (which may include file paths) stay in the terminal
    send(res, 500, { error: "internal error" });
  }
});

server.listen(PORT, HOST, () => {
  // Actual port (PORT=0 picks a free one, used by the tests).
  console.log(`Platform 3${MOCK ? " (MOCK data)" : ""} on http://localhost:${server.address().port} using ${configFile}`);
  if (HOST === "0.0.0.0") console.log("Reachable from other devices on this network (HOST=0.0.0.0).");
  if (ALLOWED_HOSTS.length) console.log(`Also accepting host names: ${ALLOWED_HOSTS.join(", ")}`);
});
