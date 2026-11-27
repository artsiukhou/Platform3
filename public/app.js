import { shortReason } from "./reasons.js";

// Tabs match the server's directions. Routes themselves live server-side (config.local.js).
const DIRECTIONS = { toLondon: "To London", home: "Home" };
const AUTO_SWITCH_HOUR = 14; // before this hour the page opens on "To London", after it on "Home"
const REFRESH_SECONDS = 60;

const $board = document.getElementById("board");
const $tabs = document.getElementById("tabs");
const $updated = document.getElementById("updated");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const requested = new URLSearchParams(location.search).get("dir");
let dir = DIRECTIONS[requested] ? requested : new Date().getHours() < AUTO_SWITCH_HOUR ? "toLondon" : "home";
let data = null; // last good board for the current tab
let lastOk = null; // when it arrived
let timer;

// Warnings are collapsed by default (station notices open automatically when no trains are running).
// Remember what the user opened/closed so refreshes keep it that way.
const toggled = new Map(); // key -> open?
const isOpen = (key, auto = false) => (toggled.has(key) ? toggled.get(key) : auto);

// ---------- tabs ----------
function renderTabs() {
  $tabs.innerHTML = Object.entries(DIRECTIONS)
    .map(([k, label]) => `<button data-dir="${k}" class="${k === dir ? "active" : ""}">${esc(label)}</button>`)
    .join("");
}
$tabs.addEventListener("click", (e) => {
  const k = e.target.dataset?.dir;
  if (!k || k === dir) return;
  dir = k;
  history.replaceState(null, "", `?dir=${k}`);
  data = lastOk = null;
  renderTabs();
  render();
  load();
});

// ---------- board ----------
function status(s) {
  if (s.cancelled) return { text: "Cancelled", cls: "bad" };
  if (s.etd === "On time") return { text: "On time", cls: "ok" };
  if (/^\d\d:\d\d$/.test(s.etd)) return { text: `Exp ${s.etd}`, cls: "bad" };
  return { text: s.etd || "—", cls: "bad" }; // "Delayed" etc.
}

function renderRow(s, multi) {
  const st = status(s);
  const arr = s.arrival ? `arr ${esc(s.arrival)}${multi && s.to ? ` · <b>${esc(s.to)}</b>` : ""}` : "";
  const tag = shortReason(s.reason);
  const key = `svc|${s.id}`;
  const open = !!s.reason && isOpen(key);
  const cls = ["row", s.cancelled && "cancelled", open && "open"].filter(Boolean).join(" ");
  // Rows with a reason are toggles: tap / Enter / Space shows the full text.
  const toggle = s.reason ? ` role="button" tabindex="0" aria-expanded="${open}" data-toggle="${esc(key)}" title="Show full reason"` : "";
  return `<div class="${cls}"${toggle}>
    <span class="time">${esc(s.std)}</span>
    <span class="dest">${esc(s.destination)}</span>
    <span class="plat">${s.platform ? "P" + esc(s.platform) : ""}</span>
    <span class="status ${st.cls}">${esc(st.text)}</span>
    ${arr || tag ? `<span class="arr"><span class="when">${arr}</span>${tag ? `<span class="tag">⚠ ${esc(tag)}</span>` : ""}</span>` : ""}
    ${open ? `<span class="reason">${esc(s.reason)}</span>` : ""}
  </div>`;
}

function renderPanel(p) {
  const multi = p.to.length > 1; // name the target station only when there is a choice
  const alertKey = `alerts|${p.from}`;
  // Auto-open notices when the station has nothing running (no trains, or all cancelled).
  const alertsOpen = p.alerts.length > 0 && isOpen(alertKey, p.services.every((s) => s.cancelled));
  const alertBtn = p.alerts.length
    ? `<button class="warn-btn${alertsOpen ? " on" : ""}" data-toggle="${esc(alertKey)}" aria-expanded="${alertsOpen}" title="Station disruption notices">⚠${p.alerts.length > 1 ? " " + p.alerts.length : ""}</button>`
    : "";
  const alerts = alertsOpen
    ? p.alerts.map((a) => `<p class="alert">${esc(a.text)}${a.link ? ` <a href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">More info ↗</a>` : ""}</p>`).join("")
    : "";
  const errors = p.errors.map((e) => `<div class="error">${esc(e)}</div>`).join("");
  const rows = p.services.length || p.errors.length
    ? p.services.map((s) => renderRow(s, multi)).join("")
    : `<div class="empty">No trains in the next 2 hours</div>`;
  return `<section class="panel">
    <h2><span>${esc(p.from)}${alertBtn}</span><span class="to">→ ${p.to.map(esc).join(" / ")}</span></h2>
    ${alerts}${rows}${errors}
  </section>`;
}

function render() {
  $board.innerHTML = data ? data.panels.map(renderPanel).join("") : "";
}

function toggle(el) {
  toggled.set(el.dataset.toggle, el.getAttribute("aria-expanded") !== "true");
  render();
  // Re-rendering replaces the element; keep keyboard focus on the same toggle.
  $board.querySelector(`[data-toggle="${CSS.escape(el.dataset.toggle)}"]`)?.focus();
}
$board.addEventListener("click", (e) => {
  const el = e.target.closest("[data-toggle]");
  if (el) toggle(el);
});
$board.addEventListener("keydown", (e) => {
  const el = e.target.closest('[role="button"][data-toggle]'); // real <button>s already fire click on Enter/Space
  if (el && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    toggle(el);
  }
});

async function load() {
  clearTimeout(timer);
  const forDir = dir;
  try {
    const res = await fetch(`/api/board?dir=${encodeURIComponent(forDir)}`, { cache: "no-store" });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    if (forDir !== dir) return; // tab changed while loading: the new tab's load() takes over
    data = body;
    lastOk = Date.now();
    render();
  } catch (e) {
    if (forDir !== dir) return;
    if (!data) $board.innerHTML = `<div class="error">Can't load board: ${esc(e.message)}</div>`;
  }
  tick();
  timer = setTimeout(load, REFRESH_SECONDS * 1000);
}

function tick() {
  if (!lastOk) return ($updated.textContent = "");
  const s = Math.round((Date.now() - lastOk) / 1000);
  $updated.textContent = s < 5 ? "updated just now" : `updated ${s < 120 ? s + "s" : Math.round(s / 60) + "m"} ago`;
  $updated.classList.toggle("stale", s > REFRESH_SECONDS * 3);
}
setInterval(tick, 5000);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && load());

renderTabs();
load();
