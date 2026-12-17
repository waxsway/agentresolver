import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(".github/workflows/register-agent402.yml", "utf8");

test("Agent402 ranking audit retries transient upstream failures without aborting seller refresh", () => {
  assert.match(workflow, /for attempt in 1 2 3/);
  assert.match(workflow, /route_ok=false/);
  assert.match(workflow, /status\\":\\"upstream_unavailable/);
  assert.match(workflow, /continue/);
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("curl timeout with an existing 000 status retries and recovers without a live submission", () => {
  const step = workflow.split("Register origin with Agent402 free index")[1].split("      - name:")[0];
  const script = step.split("run: |")[1].replaceAll("/tmp/register.json", "register.json");
  const cwd = mkdtempSync(join(tmpdir(), "agent402-retry-"));
  try {
    const stdout = execFileSync("bash", ["-c", [
      "export GITHUB_OUTPUT=output",
      "sleep() { :; }",
      "curl() { if [[ $attempt == 1 ]]; then printf 000; return 28; fi; printf 201; }",
      script,
      "cat output"
    ].join("\n")], { cwd, encoding: "utf8" });
    assert.match(stdout, /attempt 1 -> HTTP 000\n/);
    assert.match(stdout, /attempt 2 -> HTTP 201/);
    assert.match(stdout, /http_status=201/);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
