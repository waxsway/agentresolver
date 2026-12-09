# Guard for an existing web-search agent

Use this with an agent that already buys web-search data over x402. This example is independent of Glyphcall; it is not an endorsed or installed integration.

Run this no-wallet check from the repository root with Node.js 22+:

```sh
node scripts/probe-guard-search-workflow.mjs
```

It requests two different searches from the published paid GET endpoint and verifies the exact resource URL and $0.01 Base USDC quote, then requests an unsigned $0.001 Guard quote for each search using the observed recipient. It never signs or retries a payment and cannot measure paid delivery.

For a funded agent that has opted in, use the existing [x402 client hook](./x402-core-payment-guard.md) or [AgentResolver client package](../../packages/agentresolver-client) on the **merchant GET client**. Keep its ordinary spend controls and use a separate hook-free payment client restricted to the Guard endpoint, exact Base USDC recipient, and $0.001 maximum. Never attach the hook to the Guard payer. Use an explicit merchant allowlist and local approval for both charges. Start on new or changed payment terms rather than adding a fee to every routine request indiscriminately: on this route the extra fee is 10% of the search price before network fees.

A repeat-use activation requires two independent, settled Guard receipts from the same external agent completing useful tasks. Neither a quote, a synthetic test, nor payment to the search provider counts as AgentResolver revenue. Start with no automatic schedule.
