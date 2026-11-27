// Pure data logic (no I/O), shared by server.mjs and the tests.
import { isIP } from "node:net";

// DNS-rebinding guard. Browsers send the name you typed in the address bar as the Host header.
// Allow "localhost" and raw IP addresses (e.g. http://192.168.1.20:8787 from a phone), plus any
// names listed in ALLOWED_HOSTS. A web page that has pointed its own domain at your computer
// would arrive with that domain as Host, and is refused.
export function isAllowedHost(hostHeader, allowed = []) {
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase();
  const name = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.replace(/:\d+$/, ""); // drop the port; [IPv6]
  return name === "localhost" || isIP(name) !== 0 || allowed.includes(name);
}

export const isTime = (s) => /^\d\d:\d\d$/.test(s || "");

// [[from, to], ...] -> [{ from, to: [to, ...] }, ...], one entry per departure station, in first-seen order.
export function panelsByOrigin(pairs) {
  const panels = new Map();
  for (const [from, to] of pairs) {
    if (!panels.has(from)) panels.set(from, { from, to: [] });
    if (!panels.get(from).to.includes(to)) panels.get(from).to.push(to);
  }
  return [...panels.values()];
}

// Minutes from `now` for an "HH:MM" time, picking whichever day (yesterday/today/tomorrow) is
// within 12h, so it works across midnight in both directions (23:50 seen at 00:05 is -15, not +1425).
export function minutesFromNow(hhmm, now = new Date()) {
  const [h, m] = String(hhmm).split(":").map(Number);
  let diff = h * 60 + m - (now.getHours() * 60 + now.getMinutes());
  if (diff < -12 * 60) diff += 24 * 60;
  if (diff > 12 * 60) diff -= 24 * 60;
  return diff;
}

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeEntities = (s) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(1).replace(/^x/i, ""), /^#x/i.test(e) ? 16 : 10)) : ENTITIES[e.toLowerCase()] ?? m
  );

// NRCC disruption notice (HTML) -> { text, link } with the first https link kept separately.
export function parseNotice(html) {
  const s = String(html || "");
  const link = s.match(/href="(https:\/\/[^"]+)"/i)?.[1] ?? null;
  const text = decodeEntities(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
  return { text, link: link && decodeEntities(link) };
}

// One Darwin service -> what the page shows. `targets` = the panel's destination CRS codes.
export function normalise(svc, targets, stationName = (crs) => crs) {
  // First of the panel's target stations this train calls at.
  const stop = (svc.subsequentCallingPoints || []).flatMap((l) => l.callingPoint || []).find((cp) => targets.includes(cp.crs));
  // A train can run from here but be cancelled before reaching *your* stop (e.g. terminates early).
  // Darwin flags that as filterLocationCancelled (for the filter station) and on the calling point itself.
  const stopCancelled = !!svc.filterLocationCancelled || (!!stop && (stop.isCancelled || stop.et === "Cancelled"));
  return {
    id: svc.serviceID,
    std: svc.std,
    etd: svc.etd,
    platform: svc.platform || null,
    operator: svc.operator,
    destination: (svc.destination || []).map((d) => d.locationName).join(" & "),
    cancelled: !!svc.isCancelled || svc.etd === "Cancelled" || stopCancelled,
    reason: svc.cancelReason || svc.delayReason || stop?.cancelReason || stop?.delayReason || null,
    to: stop ? stationName(stop.crs) : null,
    arrival: stop ? (isTime(stop.et) ? stop.et : stop.st) : null, // expected (or scheduled) time at `to`
  };
}

// Several Darwin boards for one departure station (one per target) -> one merged panel body:
// de-duplicated by serviceID, sorted by expected departure (scheduled if no estimate), top `limit`.
export function mergeBoards(boards, targets, { limit = 5, stationName, now = new Date() } = {}) {
  const services = new Map();
  for (const b of boards)
    for (const svc of b.trainServices || []) if (!services.has(svc.serviceID)) services.set(svc.serviceID, normalise(svc, targets, stationName));

  const departsIn = (s) => minutesFromNow(isTime(s.etd) ? s.etd : s.std, now);

  const alerts = new Map(); // text -> notice (same notice often comes back on every board)
  for (const b of boards)
    for (const m of b.nrccMessages || []) {
      const n = parseNotice(m.Value);
      if (n.text && !alerts.has(n.text)) alerts.set(n.text, n);
    }

  return {
    services: [...services.values()].sort((a, b) => departsIn(a) - departsIn(b)).slice(0, limit),
    alerts: [...alerts.values()],
  };
}
