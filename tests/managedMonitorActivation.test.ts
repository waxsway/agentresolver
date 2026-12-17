import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

test("managed monitor paid-activation importer validates and deduplicates events", () => {
  const output = execFileSync(
    process.execPath,
    ["scripts/import-managed-monitor-activations.mjs", "--self-test"],
    { encoding: "utf8" }
  );

  assert.match(output, /"selfTest":"ok"/);
});

test("hourly managed monitoring imports paid activations before delivery", () => {
  const workflow = readFileSync(".github/workflows/managed-service-monitor.yml", "utf8");
  const paidRoute = readFileSync("src/app/api/managed-monitor-30d/route.ts", "utf8");
  const paidWrapper = readFileSync("src/lib/createDeterministicPaidRoute.ts", "utf8");
  const telemetry = readFileSync("src/lib/telemetry.ts", "utf8");

  assert.doesNotMatch(paidRoute, /managed_monitor_activation_requested/);
  assert.match(paidRoute, /managed_monitor_activation_settled/);
  assert.match(paidRoute, /onConfirmedSettlement/);
  assert.match(paidRoute, /billable: true/);
  assert.match(paidWrapper, /const confirmedSettlement = logX402Settlement/);
  assert.match(paidWrapper, /confirmedSettlement && options\.onConfirmedSettlement/);
  assert.match(telemetry, /if \(!receipt\) return false/);
  assert.match(telemetry, /return settled/);

  assert.match(workflow, /VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}/);
  assert.match(workflow, /--query 'managed_monitor_activation_settled'/);
  assert.match(workflow, /import-managed-monitor-activations\.mjs/);
  assert.match(workflow, /--registry \.managed-monitor-state\/monitoring\/registry\.json/);
  assert.match(workflow, /git add monitoring\/registry\.json monitoring\/status/);

  const importIndex = workflow.indexOf("Import verified paid managed-monitor activations");
  const checkIndex = workflow.indexOf("Run hourly managed checks");
  assert.ok(importIndex >= 0 && checkIndex > importIndex);
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("a paid activation is persisted before network delivery and delayed runs have overlap", () => {
  const workflow = readFileSync(".github/workflows/managed-service-monitor.yml", "utf8");
  const importer = workflow.indexOf("node scripts/import-managed-monitor-activations.mjs \\");
  const push = workflow.indexOf("git push origin HEAD:monitoring-state");
  const runner = workflow.indexOf("node scripts/run-managed-monitors.mjs");
  assert.ok(importer > 0 && importer < push && push < runner);
  assert.match(workflow, /--since 48h/);
});

test("expired records do not consume check capacity and a deferred service goes first next time", () => {
  const tmp = mkdtempSync(join(tmpdir(), "managed-checks-"));
  const id = (i: number) => "mon_" + i.toString(16).padStart(20, "0");
  const registry = join(tmp, "registry.json");
  const stub = join(tmp, "offline.mjs");
  const status = join(tmp, "status");
  try {
    const services = Array.from({ length: 101 }, (_, i) => ({
      id: id(i), origin: "https://example.org/", label: id(i),
      activeUntil: i < 50 ? "2020-01-01T00:00:00Z" : "2100-01-01T00:00:00Z"
    }));
    writeFileSync(registry, JSON.stringify({ schemaVersion: 1, services }));
    writeFileSync(stub, `
      globalThis.fetch = async (_url, init) => Response.json({
        monitorId: JSON.parse(init.body).label, checkedAt: new Date().toISOString(),
        health: {status:"healthy"}, drift: {detected:false}
      });
    `);
    const run = () => {
      execFileSync(process.execPath, ["--import", stub, "scripts/run-managed-monitors.mjs", registry, status],
        { stdio: "pipe" });
      return JSON.parse(readFileSync(join(status, "index.json"), "utf8")).services as {id:string;state:string}[];
    };
    const first = run();
    assert.equal(first.length, 101);
    assert.equal(first.filter(s => s.state === "expired").length, 50);
    assert.equal(first.filter(s => s.state === "active").length, 50);
    assert.equal(first.find(s => s.id === id(100))?.state, "deferred");
    assert.equal(run().find(s => s.id === id(100))?.state, "active");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
