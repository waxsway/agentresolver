import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MANAGED_CHECKOUT_PATH,
  checkManagedEnrollment,
  managedCheckoutRequest,
  managedCheckoutStatusPath,
  obtainManagedQuote
} from "../src/lib/managedMonitorCheckout";

const target = {
  label: null,
  origin: "https://seller.example/",
  mcpEndpoint: "https://seller.example/mcp",
  x402Endpoint: "https://seller.example/api/paid?mode=live"
};
const base = {
  scheme: "exact",
  payTo: "0x66E19457fFC829E8Ed74706f5c1399C6F6466dE8",
  network: "eip155:8453",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  amount: "19000000"
};
const solana = {
  scheme: "exact",
  payTo: "AoQNzm7dB7dhBXfgq9ywqkfkS68fg2e1JwcxrgXnkLXa",
  network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  asset: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  amount: "19000000"
};
function challenge(accepts: unknown[], url = "https://agentresolver.vercel.app/api/managed-monitor-30d") {
  return new Response(null, { status: 402, headers: {
    "Payment-Required": Buffer.from(JSON.stringify({ x402Version: 2, resource: { url }, accepts })).toString("base64url")
  }});
}

test("unsigned quote POST carries the exact scanned origin and endpoints", async () => {
  const body = managedCheckoutRequest(target);
  assert.deepEqual(body, { ...target, label: "seller.example" });
  let calls = 0;
  const quote = await obtainManagedQuote(body, async (url, init) => {
    calls++;
    assert.equal(url, MANAGED_CHECKOUT_PATH);
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    assert.deepEqual([...new Headers(init?.headers)], [["content-type", "application/json"]]);
    assert.deepEqual(JSON.parse(String(init?.body)), body);
    return challenge([base, solana]);
  });
  assert.equal(calls, 1);
  assert.deepEqual(quote, { networks: ["Base", "Solana"] });
});

test("quote fails closed when response is not a matching USDC challenge", async () => {
  const body = managedCheckoutRequest(target);
  await assert.rejects(obtainManagedQuote(body, async () => new Response(null, { status: 200 })));
  await assert.rejects(obtainManagedQuote(body, async () => new Response(null, { status: 402 })));
  await assert.rejects(obtainManagedQuote(body, async () => challenge([{ ...base, amount: "29000000" }])));
  await assert.rejects(obtainManagedQuote(body, async () => challenge([{ ...base, asset: "unknown" }])));
});

test("a status link uses the same scan monitor id and optional targets are omitted", () => {
  assert.deepEqual(managedCheckoutRequest({ origin: "https://seller.example/" }), {
    origin: "https://seller.example/", label: "seller.example"
  });
  assert.equal(managedCheckoutStatusPath("mon_12345678901234567890"), "/api/managed-monitor-status?id=mon_12345678901234567890");
});

test("enrollment check separates a queued or absent record from service failure", async () => {
  const id = "mon_12345678901234567890";
  assert.equal(await checkManagedEnrollment(id, async (url, init) => {
    assert.equal(url, managedCheckoutStatusPath(id));
    assert.equal(init?.method ?? "GET", "GET");
    return Response.json({ error: "MONITOR_NOT_ACTIVE" }, { status: 404 });
  }), "not-active");
  assert.equal(await checkManagedEnrollment(id, async () => Response.json({ id })), "record-available");
  await assert.rejects(checkManagedEnrollment(id, async () => Response.json({ error: "MONITOR_STATE_UNAVAILABLE" }, { status: 503 })));
});

test("checkout refuses misdirected quotes even alongside a valid option", async () => {
  const body = managedCheckoutRequest(target);
  for (const response of [
    challenge([base], "https://example.org/api/managed-monitor-30d"),
    challenge([{ ...base, payTo: undefined }]),
    challenge([solana, { ...base, payTo: "0x" + "1".repeat(40) }]),
    challenge([base, { ...solana, payTo: solana.payTo.toLowerCase() }]),
    challenge([base, { ...solana, amount: "19000001" }])
  ]) await assert.rejects(obtainManagedQuote(body, async () => response));
});
