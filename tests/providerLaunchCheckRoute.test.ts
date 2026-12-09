import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { validateDiscoveryExtensionSpec } from "@x402/extensions/bazaar";
import { parseProviderLaunchCheckInput, providerLaunchReferenceInput } from "../src/lib/providerLaunchCheck";
import { GET, POST } from "../src/app/api/provider-launch-check/route";

test("provider launch check advertises a $0.05 x402 seller purchase", async () => {
  const response = await GET(new NextRequest(
    "https://agentresolver.vercel.app/api/provider-launch-check",
    { method: "GET", headers: { "user-agent": "provider-seller-test" } }
  ));
  assert.equal(response.status, 402);
  const body = await response.json() as any;
  assert.ok(body.accepts?.some((offer: any) =>
    offer.network === "eip155:8453" &&
    offer.amount === "50000"
  ));
  assert.match(String(body.resource?.description || ""), /provider|seller|distribution/i);
});


test("provider launch check exposes a paid GET execution contract for external probe networks", async () => {
  const response = await GET(new NextRequest(
    "https://agentresolver.vercel.app/api/provider-launch-check",
    { method: "GET", headers: { "user-agent": "provider-probe-test" } }
  ));
  assert.equal(response.status, 402);
  const body = await response.json() as any;
  assert.ok(body.accepts?.some((offer: any) =>
    offer.network === "eip155:8453" &&
    offer.amount === "50000"
  ));
  assert.equal(body.extensions?.bazaar?.info?.input?.method, "GET");
});


test("launch-listing agents can build a valid example from GET and POST challenges", async () => {
  const endpoint = "https://agentresolver.vercel.app/api/provider-launch-check";
  const reference = "https://agentresolver.vercel.app/api/x402-ping";
  const getResponse = await GET(new NextRequest(endpoint, { method: "GET" }));
  assert.equal(getResponse.status, 402);
  const required = getResponse.headers.get("payment-required");
  assert.ok(required);
  assert.ok(Buffer.byteLength(required, "utf8") < 4096);
  const getBody = await getResponse.json() as any;
  const getBazaar = getBody.extensions.bazaar;
  assert.equal(validateDiscoveryExtensionSpec(getBazaar).valid, true);
  assert.equal(getBazaar.info.input.method, "GET");
  const query = new URLSearchParams(Object.fromEntries(
    Object.entries(getBazaar.info.input.queryParams).map(([key, value]) => [key, String(value)])
  ));
  assert.equal(query.get("probeUrl"), reference);
  const parsedGet = providerLaunchReferenceInput(query);
  assert.equal(parsedGet.endpoint, reference);
  assert.equal(parsedGet.priceUsd, 0.001);
  const quote = await GET(new NextRequest(endpoint + "?" + query.toString(), { method: "GET" }));
  assert.equal(quote.status, 402);
  assert.ok((await quote.json() as any).accepts.some((offer: any) => offer.amount === "50000"));

  const postResponse = await POST(new NextRequest(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(Object.fromEntries(query)),
  }));
  assert.equal(postResponse.status, 402);
  const postHeader = postResponse.headers.get("payment-required");
  assert.ok(postHeader);
  assert.ok(Buffer.byteLength(postHeader, "utf8") < 4096);
  const postBody = await postResponse.json() as any;
  const postBazaar = postBody.extensions.bazaar;
  assert.equal(validateDiscoveryExtensionSpec(postBazaar).valid, true);
  assert.equal(postBazaar.info.input.method, "POST");
  const parsedPost = parseProviderLaunchCheckInput(postBazaar.info.input.body);
  assert.equal(parsedPost.endpoint, parsedGet.endpoint);
  assert.equal(parsedPost.probeUrl, parsedGet.probeUrl);
  assert.equal(parsedPost.priceUsd, parsedGet.priceUsd);
});
