// Starts the real server (mock data, random free port) and checks its security behaviour over HTTP.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
let server, port;

before(async () => {
  server = spawn(process.execPath, ["server.mjs"], {
    cwd: root,
    // No .env loading here: the tests never need (or see) a real API key.
    env: { PATH: process.env.PATH, MOCK: "1", PORT: "0", ALLOWED_HOSTS: "my-mac.local" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  port = await new Promise((resolve, reject) => {
    let out = "";
    server.stdout.on("data", (d) => {
      out += d;
      const m = out.match(/http:\/\/localhost:(\d+)/);
      if (m) resolve(Number(m[1]));
    });
    server.on("exit", (code) => reject(new Error(`server exited (${code}): ${out}`)));
  });
});
after(() => server?.kill());

// Raw request so we control the Host header and the exact path (fetch would normalise both).
function get(path, host = `localhost:${port}`) {
  return new Promise((resolve, reject) => {
    http.get({ port, path, headers: { host } }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", reject);
  });
}

test("serves the page and the board with security headers", async () => {
  const page = await get("/");
  assert.equal(page.status, 200);
  assert.match(page.headers["content-security-policy"], /default-src 'self'/);
  assert.match(page.headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.equal(page.headers["x-content-type-options"], "nosniff");
  assert.equal(page.headers["referrer-policy"], "no-referrer");
  const board = await get("/api/board?dir=toLondon");
  assert.equal(board.status, 200);
  assert.ok(JSON.parse(board.body).panels.length > 0);
});

test("refuses unknown host names (DNS rebinding), allows IPs and ALLOWED_HOSTS", async () => {
  assert.equal((await get("/api/board?dir=home", `evil.example:${port}`)).status, 403);
  assert.equal((await get("/api/board?dir=home", `127.0.0.1:${port}`)).status, 200);
  assert.equal((await get("/api/board?dir=home", `my-mac.local:${port}`)).status, 200);
});

test("never exposes files outside public/ or internal error details", async () => {
  for (const p of ["/../server.mjs", "/%2e%2e/server.mjs", "/..%2fconfig.example.js", "/%2e%2e%2f.env", "/.env", "/%E0%A4%A", "/app.js%00.html"]) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    assert.ok(!r.body.includes("/Users/") && !r.body.includes(root), `${p} leaked a path: ${r.body}`);
  }
});
