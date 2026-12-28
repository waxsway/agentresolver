import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cdpFacilitatorCapabilities,
  cdpFacilitatorCredentials,
  cdpFacilitatorCredentialsPresent,
  cdpFacilitatorEnabled,
  cdpFacilitatorEnabledFor
} from "../src/lib/createDeterministicPaidRoute";
import { AGENTRESOLVER_TRUST_CONTRACT } from "../src/lib/trustContract";

test("CDP facilitator is disabled unless explicitly set to 1", () => {
  assert.equal(cdpFacilitatorEnabled({}), false);
  assert.equal(cdpFacilitatorEnabled({ AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "0" }), false);
  assert.equal(cdpFacilitatorEnabled({ AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "true" }), false);
  assert.equal(cdpFacilitatorEnabled({ AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "1" }), true);
});

test("CDP facilitator defaults to the settlement canary only", () => {
  assert.deepEqual([...cdpFacilitatorCapabilities({})], ["x402-ping"]);
  assert.equal(
    cdpFacilitatorEnabledFor("x402-ping", { AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "1" }),
    true
  );
  assert.equal(
    cdpFacilitatorEnabledFor("http-inspect", { AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "1" }),
    false
  );
  assert.equal(
    cdpFacilitatorEnabledFor("x402-payment-preflight", {
      AGENTRESOLVER_CDP_FACILITATOR_ENABLED: "1",
      AGENTRESOLVER_CDP_FACILITATOR_CAPABILITIES: "x402-ping,x402-payment-preflight"
    }),
    true
  );
});

test("CDP facilitator requires both API credential fields", () => {
  assert.equal(cdpFacilitatorCredentialsPresent({}), false);
  assert.equal(cdpFacilitatorCredentialsPresent({ CDP_API_KEY_ID: "id" }), false);
  assert.equal(cdpFacilitatorCredentialsPresent({ CDP_API_KEY_SECRET: "secret" }), false);
  assert.equal(cdpFacilitatorCredentialsPresent({
    CDP_API_KEY_ID: "id",
    CDP_API_KEY_SECRET: "secret"
  }), true);
});

test("CDP facilitator accepts the existing production credential aliases", () => {
  assert.deepEqual(
    cdpFacilitatorCredentials({
      CDI_API_KEY_ID: "alias-id",
      CDP_API_SECRET: "alias-secret"
    }),
    { apiKeyId: "alias-id", apiKeySecret: "alias-secret" }
  );
  assert.equal(
    cdpFacilitatorCredentialsPresent({
      CDI_API_KEY_ID: "alias-id",
      CDP_API_SECRET: "alias-secret"
    }),
    true
  );
});

test("canonical CDP credential names take precedence over aliases", () => {
  assert.deepEqual(
    cdpFacilitatorCredentials({
      CDP_API_KEY_ID: "canonical-id",
      CDI_API_KEY_ID: "alias-id",
      CDP_API_KEY_SECRET: "canonical-secret",
      CDP_API_SECRET: "alias-secret"
    }),
    { apiKeyId: "canonical-id", apiKeySecret: "canonical-secret" }
  );
});

test("CDP compatibility preserves the non-custodial trust boundary", () => {
  const cdp = AGENTRESOLVER_TRUST_CONTRACT.optionalPaymentRails.cdpFacilitator;

  assert.equal(cdp.defaultEnabled, false);
  assert.equal(cdp.holdsBuyerFunds, false);
  assert.equal(cdp.buyerAuthorizationRequired, true);
  assert.equal(AGENTRESOLVER_TRUST_CONTRACT.paymentModel.custodial, false);
  assert.equal(AGENTRESOLVER_TRUST_CONTRACT.paymentModel.forwardsThirdPartyPrincipalPayments, false);
});

test("example configuration keeps CDP facilitator disabled", () => {
  const env = readFileSync(".env.example", "utf8");
  assert.match(env, /^AGENTRESOLVER_CDP_FACILITATOR_ENABLED=0$/m);
  assert.match(env, /^AGENTRESOLVER_CDP_FACILITATOR_CAPABILITIES=x402-ping$/m);
});

test("CDP support is isolated, Base-only, and preserves PayAI as the route default", () => {
  const source = readFileSync("src/lib/createDeterministicPaidRoute.ts", "utf8");
  const config = readFileSync("src/lib/x402Config.ts", "utf8");

  assert.match(source, /import\("@coinbase\/cdp-sdk\/x402"\)/);
  assert.match(source, /createCdpFacilitatorClient\(\{/);
  assert.match(source, /const cdpBaseFacilitator = cdpFacilitator/);
  assert.match(source, /supported\.kinds\.filter\(\(kind\) => kind\.network === X402_NETWORK\)/);
  assert.match(source, /basePaymentRailForRoute\(options\)/);
  assert.match(source, /cdpOnly\s*\?\s*new x402ResourceServer\(cdpBaseFacilitator!\)/);
  assert.match(source, /const solanaEnabled = !cdpOnly && supportsSolanaPayment\(capabilityId\)/);
  assert.match(source, /if \(solanaEnabled\) \{\s*server\.register\(X402_SOLANA_NETWORK/);
  assert.match(source, /solanaFacilitator: solanaEnabled \? "payai" : null/);
  assert.match(source, /AGENTRESOLVER_CDP_FACILITATOR_ENABLED requires a CDP API key ID and API key secret/);
  assert.match(config, /https:\/\/facilitator\.payai\.network/);
});


test("CDP SDK exposes the hosted facilitator factory without activation", async () => {
  const cdpX402 = await import("@coinbase/cdp-sdk/x402");
  assert.equal(typeof cdpX402.createCdpFacilitatorClient, "function");
});
