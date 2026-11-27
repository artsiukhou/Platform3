// Run: npm test. Uses an invented board in the shape of a Darwin GetDepBoardWithDetails response
// (test/fixtures/sample-board.json: fictional stations and trains, no real National Rail data),
// plus small modifications of it for the cases it doesn't contain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { panelsByOrigin, minutesFromNow, parseNotice, normalise, mergeBoards, isAllowedHost } from "../lib.mjs";

const board = JSON.parse(readFileSync(new URL("./fixtures/sample-board.json", import.meta.url), "utf8"));
const clone = (o) => structuredClone(o);
const at = (hhmm) => new Date(`2026-01-01T${hhmm}:00`); // local time, like Darwin's
const names = { KGC: "Kingsbridge", UPV: "Upton Parva" }; // config name differs from Darwin's on purpose
const stationName = (crs) => names[crs] || crs;

test("panelsByOrigin groups routes by departure station, keeping first-seen order", () => {
  assert.deepEqual(panelsByOrigin([["A", "X"], ["B", "X"], ["A", "Y"], ["A", "X"], ["C", "Y"]]), [
    { from: "A", to: ["X", "Y"] },
    { from: "B", to: ["X"] },
    { from: "C", to: ["Y"] },
  ]);
});

test("minutesFromNow handles midnight in both directions", () => {
  assert.equal(minutesFromNow("22:15", at("22:00")), 15);
  assert.equal(minutesFromNow("21:55", at("22:00")), -5); // just departed
  assert.equal(minutesFromNow("00:10", at("23:50")), 20); // after midnight
  assert.equal(minutesFromNow("23:50", at("00:05")), -15); // just before midnight
});

test("parseNotice strips HTML, decodes entities and keeps the link", () => {
  const n = parseNotice(board.nrccMessages[0].Value);
  assert.equal(n.text, "Engineering works between Midway and Kingsbridge Central this weekend. Fish & chips are not affected. See details.");
  assert.equal(n.link, "https://example.com/disruptions/sample");
  assert.equal(parseNotice('<a href="http://insecure.example/">x</a>').link, null); // https links only
  assert.deepEqual(parseNotice("<p>Fish &amp; chips &#39;n&#x27; peas</p>"), { text: "Fish & chips 'n' peas", link: null });
});

test("normalise reads a delayed service", () => {
  const svc = board.trainServices.find((s) => s.std === "22:15");
  const n = normalise(svc, ["KGC"], stationName);
  assert.equal(n.id, svc.serviceID);
  assert.equal(n.etd, "22:26");
  assert.equal(n.platform, "4");
  assert.equal(n.destination, "Kingsbridge Central"); // the train's own destination, from Darwin
  assert.equal(n.cancelled, false);
  assert.equal(n.to, "Kingsbridge"); // your station, named as in your config
  assert.equal(n.arrival, "23:26"); // expected, not the scheduled 23:18
  assert.match(n.reason, /signalling problem/);
});

test("normalise: missing platform becomes null", () => {
  const svc = board.trainServices.find((s) => !s.platform);
  assert.equal(normalise(svc, ["KGC"]).platform, null);
});

test("normalise: a train cancelled before your stop counts as cancelled, with the stop's reason", () => {
  const svc = clone(board.trainServices[0]);
  const stop = svc.subsequentCallingPoints[0].callingPoint.find((cp) => cp.crs === "KGC");
  stop.isCancelled = true;
  stop.et = "Cancelled";
  stop.cancelReason = "This service will be terminated early because of a fault on this train";
  const n = normalise(svc, ["KGC"]);
  assert.equal(n.etd, "On time"); // still departs...
  assert.equal(n.cancelled, true); // ...but never reaches Kingsbridge
  assert.match(n.reason, /terminated early/);

  const flagged = clone(board.trainServices[0]);
  flagged.filterLocationCancelled = true; // Darwin's own flag for the filter station
  assert.equal(normalise(flagged, ["KGC"]).cancelled, true);
});

test("mergeBoards de-duplicates, sorts by expected departure and limits", () => {
  const { services } = mergeBoards([board, board], ["KGC"], { limit: 4, stationName, now: at("22:00") });
  assert.equal(services.length, 4);
  assert.equal(new Set(services.map((s) => s.id)).size, 4);
  // The 22:15 is expected at 22:26, so it still sits between 22:05 and 22:35.
  assert.deepEqual(services.map((s) => s.std), ["22:05", "22:15", "22:35", "23:05"]);

  // Make the 22:15 very late: it should drop below the 22:35.
  const late = clone(board);
  late.trainServices.find((s) => s.std === "22:15").etd = "22:50";
  assert.deepEqual(mergeBoards([late], ["KGC"], { limit: 3, now: at("22:00") }).services.map((s) => s.std), ["22:05", "22:35", "22:15"]);
});

test("mergeBoards de-duplicates notices across boards and skips boards without services", () => {
  const empty = { locationName: "Nowhere", trainServices: undefined, nrccMessages: undefined };
  const { alerts, services } = mergeBoards([board, empty, board], ["KGC"], { now: at("22:00") });
  assert.equal(alerts.length, 1);
  assert.equal(services.length, 5);
});

test("isAllowedHost: localhost and IP addresses pass, other names only if allowed", () => {
  for (const h of ["localhost:8787", "LOCALHOST", "127.0.0.1:8787", "192.168.1.20:8787", "[::1]:8787", "10.0.0.5"])
    assert.equal(isAllowedHost(h), true, h);
  for (const h of ["evil.example:8787", "localhost.evil.example", "my-mac.local:8787", "", undefined])
    assert.equal(isAllowedHost(h), false, String(h));
  assert.equal(isAllowedHost("my-mac.local:8787", ["my-mac.local"]), true);
  assert.equal(isAllowedHost("My-Mac.local", ["my-mac.local"]), true);
});
