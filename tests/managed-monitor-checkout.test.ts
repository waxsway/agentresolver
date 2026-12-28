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
    return challenge([base]);
  });
  assert.equal(calls, 1);
  assert.deepEqual(quote, { networks: ["Base"] });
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
    challenge([solana]),
    challenge([base, solana]),
    challenge([{ ...base, payTo: undefined }]),
    challenge([solana, { ...base, payTo: "0x" + "1".repeat(40) }]),
    challenge([base, { ...solana, payTo: solana.payTo.toLowerCase() }]),
    challenge([base, { ...solana, amount: "19000001" }])
  ]) await assert.rejects(obtainManagedQuote(body, async () => response));
});


import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/managed-monitor-30d/route";
import { buildStaticMcpPaymentRequirements } from "../src/lib/mcpPayments";
import { readFileSync } from "node:fs";
import { supportsSolanaPayment } from "../src/lib/paidCapabilities";

test("monitor quote and discovery offer only the provisioned Base recipient (without settlement)", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    assert.equal(url, "https://facilitator.payai.network/supported");
    assert.equal(init?.method ?? "GET", "GET");
    return Response.json({ kinds: [
      { x402Version: 2, scheme: "exact", network: base.network, extra: {} },
      { x402Version: 2, scheme: "exact", network: solana.network, extra: { feePayer: solana.payTo } }
    ], extensions: ["bazaar"], signers: {} });
  };
  try {
    const url = "https://agentresolver.vercel.app/api/managed-monitor-30d";
    const discovery = await GET(new NextRequest(url, { method: "GET" }));
    const runtime = await POST(new NextRequest(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(managedCheckoutRequest(target))
    }));
    for (const response of [discovery, runtime]) {
      assert.equal(response.status, 402);
      const encoded = response.headers.get("payment-required");
      assert.ok(encoded);
      const payload = JSON.parse(Buffer.from(encoded, "base64").toString());
      assert.deepEqual(payload.accepts.map(({ network, amount, payTo, asset }: typeof base) =>
        ({ network, amount, payTo: payTo.toLowerCase(), asset: asset.toLowerCase() })),
        [{ network: base.network, amount: base.amount, payTo: base.payTo.toLowerCase(), asset: base.asset.toLowerCase() }]);
      assert.deepEqual(await obtainManagedQuote(managedCheckoutRequest(target), async () => response), { networks: ["Base"] });
    }
    assert.deepEqual(buildStaticMcpPaymentRequirements("managed-monitor-30d").map(item => item.network), [base.network]);
    assert.equal(supportsSolanaPayment("x402-ping"), true);
    assert.deepEqual(buildStaticMcpPaymentRequirements("x402-ping").map(item => item.network), [base.network, solana.network]);
    assert.ok(calls.every(url => url.endsWith("/supported")));
  } finally { globalThis.fetch = originalFetch; }
});

test("public managed-monitor discovery matches its Base-only live challenge", () => {
  for (const path of ["public/.well-known/x402", "public/.well-known/x402.json"]) {
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    const resource = manifest.resources.find((item: { resource: string }) => item.resource === "POST /api/managed-monitor-30d");
    assert.deepEqual(resource.accepts.map((item: { network: string }) => item.network), [base.network]);
    assert.equal(resource.accepts[0].amount, base.amount);
  }
  const capability = JSON.parse(readFileSync("public/capabilities.json", "utf8"))
    .capabilities.find((item: { id: string }) => item.id === "managed-monitor-30d");
  assert.deepEqual(capability.payment.networks, [base.network]);
  const operation = JSON.parse(readFileSync("public/openapi.json", "utf8")).paths[MANAGED_CHECKOUT_PATH].post;
  assert.deepEqual(operation["x-payment-info"].networks, [base.network]);
  assert.deepEqual(operation["x-payment-info"].paymentOptions.map((item: {network:string}) => item.network), [base.network]);
  assert.doesNotMatch(operation.description, /Base or Solana/);
});
