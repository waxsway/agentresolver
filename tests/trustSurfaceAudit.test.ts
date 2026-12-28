import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(".github/workflows/trust-surface-audit.yml", "utf8");
const preflightWorkflow = readFileSync(".github/workflows/verify-mcp-x402-preflight-funnel.yml", "utf8");

test("trust audit supplies valid Guard input before expecting a payment challenge", () => {
  assert.match(
    workflow,
    /api\/x402-payment-preflight\?url=https%3A%2F%2Fagentresolver\.vercel\.app%2Fapi%2Fx402-ping&method=GET&maxPriceUsd=0\.01&expectedNetwork=eip155%3A8453/
  );
  assert.doesNotMatch(
    workflow,
    /"\$BASE_URL\/api\/x402-payment-preflight"\)"/
  );
});

test("trust audit uses protocol-valid PayAI discovery page size", () => {
  assert.match(workflow, /--data-urlencode 'limit=100'/);
  assert.doesNotMatch(workflow, /limit=1000/);
});


test("trust audit reads extension metadata from the standard Payment-Required header", () => {
  assert.match(workflow, /payment_required=.*payment-required:/);
  assert.match(workflow, /payload\.get\("extensions", \{\}\)\.get\("bazaar"/);
  assert.match(workflow, /\/tmp\/preflight\.json/);
});

test("preflight monitor follows the dedicated buyer-setup handoff instead of stale mirrored-body metadata", () => {
  assert.match(preflightWorkflow, /x-agentresolver-buyer-setup:/);
  assert.match(preflightWorkflow, /http-x402-buyer-setup\.json/);
  assert.match(preflightWorkflow, /mode == "challenge_compact"/);
  assert.doesNotMatch(preflightWorkflow, /\.buyerSetup\.method/);
  assert.doesNotMatch(preflightWorkflow, /extensions\]\["agentresolver"\]/);
});

test("preflight monitor self-tests on main when its workflow definition changes", () => {
  assert.match(
    preflightWorkflow,
    /push:\n\s+branches: \[main\]\n\s+paths:\n\s+- '\.github\/workflows\/verify-mcp-x402-preflight-funnel\.yml'/
  );
});

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Agent402 routing audit retries transient failures, covers all queries, and reports persistent faults", () => {
  const step = workflow.split("      - name: Audit Agent402 buyer routing")[1].split("      - name:")[0];
  const script = step.split("run: |")[1].replaceAll("/tmp/agent402.json", "agent402.json");
  const cwd = mkdtempSync(join(tmpdir(), "trust-route-retry-"));
  try {
    for (const persistent of [false, true]) {
      const result = spawnSync("bash", ["-c", [
        "sleep() { :; }",
        "curl() { if [[ \"$q\" == \"x402 preflight\" && ( \"$attempt\" == 1 || \"${PERSISTENT}\" == yes ) ]]; then printf 503; return 0; fi; printf '{\"results\":[]}' > agent402.json; printf 200; }",
        script
      ].join("\n")], { cwd, encoding: "utf8", env: { ...process.env, PERSISTENT: persistent ? "yes" : "no" } });
      assert.equal(result.status, persistent ? 1 : 0, result.stderr);
      assert.match(result.stdout, /x402 preflight.*attempt 1 -> HTTP 503/);
      assert.match(result.stdout, /x402 preflight.*attempt 2 -> HTTP (200|503)/);
      assert.match(result.stdout, /payTo verification.*attempt 1 -> HTTP 200/);
      assert.match(result.stdout, /verify endpoint before paying.*attempt 1 -> HTTP 200/);
      if (persistent) assert.match(result.stdout, /unavailable \(HTTP 503\)/);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test("independent marketplace audits are not skipped when Agent402 is unavailable", () => {
  for (const title of ["Audit AgentCash buyer-search visibility", "Audit true402 public catalog state", "Audit facilitator and Circle discovery catalogs"]) {
    const step = workflow.split("      - name: " + title)[1];
    assert.ok(step.startsWith("\n        if: ${{ !cancelled() }}"));
  }
});
