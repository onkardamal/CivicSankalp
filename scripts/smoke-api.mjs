import { spawn } from "node:child_process";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function withTimeout(promise, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(`Timed out after ${ms}ms: ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

function pickPort() {
  const base = 5800;
  const span = 400;
  return base + Math.floor(Math.random() * span);
}

async function waitForServer(url, msTotal = 20_000) {
  const start = Date.now();
  while (Date.now() - start < msTotal) {
    try {
      const res = await fetch(`${url}/api/stats`, { method: "GET" });
      if (res.ok || res.status === 401 || res.status === 403) return;
    } catch {
      // ignore until ready
    }
    await sleep(300);
  }
  throw new Error(`Server did not become ready at ${url} within ${msTotal}ms`);
}

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  const adminPw = process.env.ADMIN_PASSWORD;

  if (!dbUrl) {
    console.log("[smoke] Skipping API smoke test: DATABASE_URL is not set.");
    process.exit(0);
  }

  const port = pickPort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, ["server_dist/index.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: process.env.NODE_ENV || "test",
      ADMIN_PASSWORD: adminPw || "local-smoke-admin-password",
      DATABASE_URL: dbUrl,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += String(d)));
  child.stderr.on("data", (d) => (stderr += String(d)));
  child.on("error", (err) => {
    throw err;
  });

  const cleanup = () => {
    if (!child.killed) child.kill();
  };
  process.on("exit", cleanup);
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  try {
    await withTimeout(waitForServer(baseUrl), 25_000, "waitForServer");

    const endpoints = [
      ["/api/stats", 200],
      ["/api/leaderboard", 200],
      ["/api/reports?limit=1", 200],
    ];

    for (const [path, expected] of endpoints) {
      const res = await withTimeout(fetch(`${baseUrl}${path}`), 10_000, `GET ${path}`);
      if (res.status !== expected) {
        const body = await res.text().catch(() => "");
        throw new Error(
          `[smoke] ${path} expected ${expected}, got ${res.status}\n` +
            `Response: ${body.slice(0, 500)}`
        );
      }
      await res.json();
    }

    console.log("[smoke] OK");
  } catch (e) {
    console.error(String(e instanceof Error ? e.stack || e.message : e));
    if (stdout.trim()) console.error("\n[server stdout]\n" + stdout.slice(-4000));
    if (stderr.trim()) console.error("\n[server stderr]\n" + stderr.slice(-4000));
    process.exitCode = 1;
  } finally {
    cleanup();
  }
}

await main();

