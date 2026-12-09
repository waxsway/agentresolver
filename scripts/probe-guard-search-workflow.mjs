// Live, unsigned compatibility probe. This file has no signer or payment retry.
import assert from "node:assert/strict";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913".toLowerCase();
const BASE = "eip155:8453";
const GUARD = "https://agentresolver.vercel.app/api/payment-guard";
const TARGET = "https://glyphcall.com/search/web";
const TOPICS = ["OpenStreetMap", "Wikidata"];

async function quote(url) {
  const limit = AbortSignal.timeout(12000);
  const response = await fetch(url, { method: "GET", redirect: "error", signal: limit });
  assert.equal(response.status, 402, `No payment challenge from ${url.origin}`);
  const raw = response.headers.get("payment-required");
  assert.ok(raw, `Missing x402 payment header from ${url.origin}`);
  const challenge = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  assert.equal(challenge.x402Version, 2);
  const offer = challenge.accepts.find(
    ({ scheme, network, asset }) =>
      scheme === "exact" && network === BASE && asset?.toLowerCase() === USDC,
  );
  assert.ok(offer, `Missing exact Base USDC quote from ${url.origin}`);
  assert.match(offer.payTo, /^0x[0-9a-f]{40}$/i);
  return { challenge, offer };
}

for (const topic of TOPICS) {
  const target = new URL(TARGET);
  target.searchParams.set("q", topic);
  const merchant = await quote(target);
  assert.equal(merchant.challenge.resource?.url, target.href, "Merchant must bind exact query URL");
  assert.equal(merchant.offer.amount, "10000", "Unexpected search price; stop and review");
  const guard = new URL(GUARD);
  guard.searchParams.set("url", target.href);
  guard.searchParams.set("method", "GET");
  guard.searchParams.set("maxPriceUsd", "0.01");
  guard.searchParams.set("expectedPayTo", merchant.offer.payTo);
  guard.searchParams.set("expectedNetwork", BASE);
  const verification = await quote(guard);
  assert.equal(verification.offer.amount, "1000", "Unexpected Guard price; stop and review");
  console.log(JSON.stringify({
    topic,
    result: "unsigned_quotes_verified",
    target: target.href,
    network: BASE,
    targetAmountAtomic: merchant.offer.amount,
    guardAmountAtomic: verification.offer.amount,
    signedRequests: 0,
    payments: 0
  }));
}
