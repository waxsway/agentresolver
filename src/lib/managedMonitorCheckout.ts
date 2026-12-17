// Public receivers pinned for this checkout. A price or token match alone is insufficient.
const BASE_RECEIVER = "0x66e19457ffc829e8ed74706f5c1399c6f6466de8";
const SOLANA_RECEIVER = "AoQNzm7dB7dhBXfgq9ywqkfkS68fg2e1JwcxrgXnkLXa";
export const MANAGED_CHECKOUT_PATH = "/api/managed-monitor-30d";
export const MANAGED_CHECKOUT_ORIGIN = "https://agentresolver.vercel.app";
export const MANAGED_CHECKOUT_USDC = 19;
const AMOUNT = String(MANAGED_CHECKOUT_USDC * 1_000_000);
const BASE_USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const SOLANA_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type ManagedCheckoutTarget = {
  label?: string | null;
  origin: string;
  mcpEndpoint?: string | null;
  x402Endpoint?: string | null;
};

export function managedCheckoutRequest(target: ManagedCheckoutTarget) {
  return {
    label: target.label || new URL(target.origin).hostname,
    origin: target.origin,
    ...(target.mcpEndpoint ? { mcpEndpoint: target.mcpEndpoint } : {}),
    ...(target.x402Endpoint ? { x402Endpoint: target.x402Endpoint } : {})
  };
}

export function managedCheckoutStatusPath(id: string) {
  return "/api/managed-monitor-status?id=" + encodeURIComponent(id);
}

export async function obtainManagedQuote(
  requestBody: ReturnType<typeof managedCheckoutRequest>,
  request: typeof fetch = fetch
) {
  const response = await request(MANAGED_CHECKOUT_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
    credentials: "omit",
    cache: "no-store",
    redirect: "error"
  });
  const challenge = response.headers.get("payment-required");
  if (response.status !== 402 || !challenge) {
    throw new Error("The payment quote is unavailable. No payment was sent.");
  }
  const normalized = challenge.replace(/-/g, "+").replace(/_/g, "/");
  const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(normalized), c => c.charCodeAt(0))));
  const networks = new Set<string>();
  if (payload?.x402Version === 2 &&
      payload.resource?.url === MANAGED_CHECKOUT_ORIGIN + MANAGED_CHECKOUT_PATH &&
      Array.isArray(payload.accepts)) {
    for (const option of payload.accepts) {
      if (!option || option.scheme !== "exact" || option.amount !== AMOUNT || typeof option.asset !== "string" ||
          typeof option.payTo !== "string") throw new Error("Unexpected payment terms. No payment was sent.");
      if (option.network === "eip155:8453" && option.asset.toLowerCase() === BASE_USDC && option.payTo.toLowerCase() === BASE_RECEIVER) networks.add("Base");
      else if (option.network === "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" && option.asset === SOLANA_USDC && option.payTo === SOLANA_RECEIVER) networks.add("Solana");
      else throw new Error("Unexpected network, asset or recipient. No payment was sent.");
    }
  }
  if (networks.size === 0) {
    throw new Error("The payment terms did not match 19 USDC. No payment was sent.");
  }
  return { networks: [...networks] };
}

export async function checkManagedEnrollment(id: string, request: typeof fetch = fetch) {
  const response = await request(managedCheckoutStatusPath(id), {
    credentials: "omit", cache: "no-store", redirect: "error"
  });
  if (response.status === 404) {
    const body = await response.json().catch(() => null);
    if (body?.error === "MONITOR_NOT_ACTIVE") return "not-active";
  }
  if (!response.ok) throw new Error("Monitoring status is temporarily unavailable.");
  const record = await response.json();
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error("Monitoring status is temporarily unavailable.");
  }
  return "record-available";
}
