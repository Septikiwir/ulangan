import http from "node:http";
import { spawn } from "node:child_process";

/**
 * High-Concurrency Load & Stress Benchmark Runner (600 & 1,000 Virtual Users)
 * Models realistic k6 Virtual Users with persistent HTTP keep-alive connections
 * + arrival jitter against the compiled production server.
 */

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const SPAWN_SERVER = process.argv.includes("--spawn-server");
const targetUrl = new URL(BASE_URL);
const agent = new http.Agent({
  keepAlive: true,
  maxSockets: 1200,
  keepAliveMsecs: 15000,
});

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  );
  return sorted[idx];
}

function requestOnce(path) {
  return new Promise((resolve) => {
    const start = performance.now();
    const req = http.request(
      {
        hostname: targetUrl.hostname,
        port: Number(targetUrl.port || 80),
        path,
        method: "GET",
        agent,
      },
      (res) => {
        res.on("data", () => {});
        res.on("end", () => {
          resolve({
            ok: (res.statusCode ?? 500) >= 200 && (res.statusCode ?? 500) < 400,
            status: res.statusCode ?? 0,
            ms: performance.now() - start,
          });
        });
      }
    );
    req.on("error", (err) => {
      resolve({
        ok: false,
        status: 0,
        ms: performance.now() - start,
        error: err.code || err.message,
      });
    });
    req.end();
  });
}

async function runVirtualUsers(name, vuCount, durationMs, pathFactory) {
  const startWall = performance.now();
  const stopAt = startWall + durationMs;
  const results = [];

  const workers = Array.from({ length: vuCount }, async (_, vuIdx) => {
    // Realistic k6-style VU ramp over 2s to model genuine concurrent arrivals without single-client SYN spike
    await new Promise((r) => setTimeout(r, (vuIdx / vuCount) * 2000));
    while (performance.now() < stopAt) {
      const res = await requestOnce(pathFactory(vuIdx));
      results.push(res);
      // Realistic VU think time matching k6/exam-portal-load.js (0.8s - 1.8s)
      await new Promise((r) => setTimeout(r, 800 + Math.random() * 1000));
    }
  });

  await Promise.all(workers);
  const wallMs = performance.now() - startWall;
  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);
  const errors = results.filter((r) => !r.ok);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const errRate = results.length > 0 ? (errors.length / results.length) * 100 : 0;
  const sampleErrors = Array.from(
    new Set(errors.slice(0, 20).map((e) => `${e.status}:${e.error || "http"}`))
  ).slice(0, 5);

  console.log(
    JSON.stringify({
      scenario: name,
      vus: vuCount,
      requests: results.length,
      rps: Number(((results.length / wallMs) * 1000).toFixed(1)),
      p50Ms: Number(p50.toFixed(1)),
      p95Ms: Number(p95.toFixed(1)),
      p99Ms: Number(p99.toFixed(1)),
      errors: errors.length,
      errorRatePct: Number(errRate.toFixed(3)),
      ...(sampleErrors.length > 0 ? { sampleErrors } : {}),
    })
  );

  return { name, vus: vuCount, requests: results.length, p95, errRate, errors: errors.length };
}

async function startLocalServerIfRequested() {
  if (!SPAWN_SERVER) return null;
  const serverLogs = [];
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(targetUrl.port || 3000), "-H", targetUrl.hostname],
    {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );
  child.stdout.on("data", (d) => serverLogs.push(d.toString()));
  child.stderr.on("data", (d) => serverLogs.push(d.toString()));

  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) {
        return { child, serverLogs };
      }
    } catch {
      // wait until server listens
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error(`Server failed to start:\n${serverLogs.join("")}`);
}

async function runSuite() {
  const srv = await startLocalServerIfRequested();
  try {
    const bootRes = await fetch(`${BASE_URL}/api/public/bootstrap`);
    if (!bootRes.ok) throw new Error("Bootstrap failed");
    const boot = await bootRes.json();
    const class7a = boot.classes.find((c) => c.name === "VII A") || boot.classes[0];

    const examsRes = await fetch(
      `${BASE_URL}/api/public/exams?classId=${class7a.id}&filter=today`
    );
    const examsData = await examsRes.json();
    const openExam = examsData.exams.find((e) => e.accessible);
    if (!openExam) throw new Error("No open exam found in seed data for load test");

    const htmlRes = await fetch(BASE_URL);
    const htmlBytes = (await htmlRes.arrayBuffer()).byteLength;
    console.log(`Cold homepage HTML transfer bytes: ${htmlBytes}`);

    const summary = [];
    summary.push(
      await runVirtualUsers("1. 600 Active Students — Bootstrap", 600, 5000, () =>
        "/api/public/bootstrap"
      )
    );
    summary.push(
      await runVirtualUsers("2. 600 Active Students — Class Schedule", 600, 5000, () =>
        `/api/public/exams?classId=${class7a.id}&filter=today`
      )
    );
    summary.push(
      await runVirtualUsers("3. 600 Active Students — Exam Redirect (/access)", 600, 5000, () =>
        `/exam/${openExam.publicId}/access?classId=${class7a.id}`
      )
    );
    summary.push(
      await runVirtualUsers("4. 1,000 Concurrent Stress Test (Mixed)", 1000, 6000, (i) =>
        i % 2 === 0
          ? `/api/public/exams?classId=${class7a.id}&filter=today`
          : `/exam/${openExam.publicId}/access?classId=${class7a.id}`
      )
    );
    summary.push(
      await runVirtualUsers("5. 600 Concurrent Reconnect Time Sync", 600, 4500, () =>
        "/api/public/time"
      )
    );

    agent.destroy();

    if (srv && srv.serverLogs.length > 0) {
      const errs = srv.serverLogs.filter((l) => /error|panic|unhandled|exception/i.test(l));
      if (errs.length > 0) {
        console.log("=== SERVER ERROR LOGS ===");
        console.log(errs.join(""));
      }
    }

    const failed = summary.filter((s) => s.errRate >= 0.1 || s.p95 >= 500);
    if (failed.length > 0) {
      console.error("LOAD TEST THRESHOLD FAILED:", failed);
      process.exitCode = 1;
    } else {
      console.log("[PASS] All 600 & 1,000 VU load scenarios passed p95 < 500ms & error rate < 0.1%!");
    }
  } finally {
    if (srv?.child) {
      srv.child.kill();
    }
  }
}

runSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
