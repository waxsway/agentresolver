import { callerHash, callerNetworkHash, requestCountry, safeUserAgent } from "@/lib/telemetry";

export type TrafficClass =
  | "internal_test"
  | "automated_fetch"
  | "directory_probe"
  | "liveness_crawler"
  | "agent_discovery"
  | "qualified_intent"
  | "paid_retry"
  | "unknown_external";

export type TrafficClassification = {
  trafficClass: TrafficClass;
  external: boolean;
  sponsorEligible: boolean;
  reason: string;
};

const INTERNAL_UA = [
  "agentresolver-direct-paid-mcp-smoke",
  "agentresolver-production-smoke"
];

const AUTOMATED_FETCH_UA = [
  "vercel mcp fetch"
];

const DIRECTORY_UA = [
  "toolhub-crawler/",
  "mcp-index/",
  "x402scan",
  "agent402",
  "market402",
  "402index",
  "x402dash",
  "rokmcp",
  "pulsefeed",
  "x402lens",
  "402explorer",
  "payai-bazaar",
  "coinbasebazaardiscovery",
  "agent-tools.cloud-crawler",
  "agentindexbot",
  "easy402-indexer",
  "brickbluebot",
  "zerobot",
  "agentexchange-bazaar",
  "allow402-quote"
];

const LIVENESS_UA = [
  "botsrated-mcp-probe/",
  "botsrated-panel/",
  "faceabotprobe/",
  "kitscout-free-test/",
  "nohumans.directory-probe",
  "sentineloracle",
  "mcpbeat",
  "catalog-health",
  "mcp-checker",
  "mcpcheckup",
  "x402-radar-prober",
  "agentprobe",
  "liveness",
  "health-check",
  "healthcheck",
  "uptime",
  "carbonmonitor",
  "mako-pulse-prober",
  "x402-observer",
  "lumiere-paycheck-prober",
  "forum-labs-trust-prober",
  "settledprobe",
  "x402watch",
  "x402-census-probe",
  "analoghubris-trustindex",
  "x402-reliability-probe",
  "mainstreethealthprobe",
  "payapi-healthcheck",
  "payapi-desk-probe",
  "probe402",
  "touchstone-probe",
  "nitrograph",
  "x402-doctor",
  "wknipe-x402-status",
  "mizan",
  "toolassay",
  "ferulcrawler",
  "entropy-daemon-trust-oracle"
];

const SELF_DECLARED_NON_BUYER_UA = [
  "no payment",
  "never settles",
  "reachability only",
  "read-only probe",
  "unpaid liveness",
  "liveness check"
];

const DISCOVERY_METHODS = new Set([
  "initialize",
  "tools/list",
  "server/discover",
  "notifications/initialized"
]);

export function classifyTraffic(
  req: Request,
  context: {
    path?: string;
    mcpMethod?: string | null;
    tool?: string | null;
    hasUserIntent?: boolean;
    hasPayment?: boolean;
    isDiscovery?: boolean;
  } = {}
): TrafficClassification {
  const ua = safeUserAgent(req).toLowerCase();
  const path = context.path || (() => {
    try { return new URL(req.url).pathname; } catch { return ""; }
  })();

  const hasPaymentSignature = Boolean(req.headers.get("payment-signature"));
  const hasLegacyXPayment = Boolean(req.headers.get("x-payment"));
  if (context.hasPayment || hasPaymentSignature || hasLegacyXPayment) {
    return {
      trafficClass: "paid_retry",
      external: true,
      sponsorEligible: false,
      reason: hasPaymentSignature
        ? "payment_signature_present"
        : hasLegacyXPayment
          ? "legacy_x_payment_present"
          : "payment_context_marked"
    };
  }

  if (req.headers.get("x-agentresolver-internal") === "1" || INTERNAL_UA.some((token) => ua.includes(token))) {
    return { trafficClass: "internal_test", external: false, sponsorEligible: false, reason: "marked_internal" };
  }

  if (AUTOMATED_FETCH_UA.some((token) => ua.includes(token))) {
    return { trafficClass: "automated_fetch", external: true, sponsorEligible: false, reason: "known_automated_fetch_user_agent" };
  }

  if (DIRECTORY_UA.some((token) => ua.includes(token))) {
    return { trafficClass: "directory_probe", external: true, sponsorEligible: false, reason: "known_directory_user_agent" };
  }

  if (LIVENESS_UA.some((token) => ua.includes(token))) {
    return { trafficClass: "liveness_crawler", external: true, sponsorEligible: false, reason: "known_liveness_user_agent" };
  }

  if (SELF_DECLARED_NON_BUYER_UA.some((token) => ua.includes(token))) {
    return { trafficClass: "liveness_crawler", external: true, sponsorEligible: false, reason: "self_declared_non_buyer_user_agent" };
  }

  if (
    context.isDiscovery ||
    (context.mcpMethod && DISCOVERY_METHODS.has(context.mcpMethod)) ||
    path.startsWith("/.well-known/") ||
    path === "/mcp/server-card" ||
    path === "/capabilities.json" ||
    path === "/openapi.json" ||
    path === "/llms.txt" ||
    path === "/sitemap.xml" ||
    path === "/docs"
  ) {
    return { trafficClass: "agent_discovery", external: true, sponsorEligible: true, reason: "machine_discovery_surface" };
  }

  if (context.hasUserIntent || (context.mcpMethod === "tools/call" && Boolean(context.tool))) {
    return { trafficClass: "qualified_intent", external: true, sponsorEligible: true, reason: "explicit_goal_or_tool_call" };
  }

  return { trafficClass: "unknown_external", external: true, sponsorEligible: true, reason: "unclassified_external_request" };
}

export function trafficLogFields(req: Request, classification: TrafficClassification) {
  return {
    callerHash: callerHash(req),
    callerNetworkHash: callerNetworkHash(req),
    ipCountry: requestCountry(req),
    userAgent: safeUserAgent(req),
    trafficClass: classification.trafficClass,
    external: classification.external,
    sponsorEligible: classification.sponsorEligible,
    trafficClassReason: classification.reason
  };
}
