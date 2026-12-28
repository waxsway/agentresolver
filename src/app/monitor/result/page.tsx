import type { Metadata } from "next";
import Link from "next/link";
import ManagedCheckout from "./managed-checkout";
import { managedCheckoutRequest } from "@/lib/managedMonitorCheckout";
import { parseServiceMonitorInput, runServiceMonitor } from "@/lib/serviceMonitor";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Agent Commerce Health Result | AgentResolver",
  description:
    "Live AgentResolver compatibility result for a public API, MCP, x402, or agent service.",
  robots: { index: false, follow: false }
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function MonitorResultPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  try {
    const input = parseServiceMonitorInput({
      origin: first(params.origin),
      mcpEndpoint: first(params.mcpEndpoint),
      x402Endpoint: first(params.x402Endpoint)
    });
    const report = await runServiceMonitor(input);

    console.log(JSON.stringify({
      event: "self_serve_monitor_report_viewed",
      at: report.checkedAt,
      monitorId: report.monitorId,
      health: report.health.status,
      readinessScore: report.snapshot.readiness.score,
      mcpConfigured: Boolean(report.target.mcpEndpoint),
      x402Configured: Boolean(report.target.x402Endpoint)
    }));

    const missing = report.snapshot.readiness.checks.filter((item) => !item.ok);
    const managedBody = managedCheckoutRequest(report.target);

    return (
      <main>
        <div className="eyebrow">LIVE AGENT COMMERCE HEALTH RESULT</div>
        <h1>{report.health.status === "healthy" ? "Healthy." : report.health.status === "down" ? "Down." : "Needs work."}</h1>
        <p className="lead">
          <code>{report.target.origin}</code> scored{" "}
          <strong>{report.snapshot.readiness.score}/100</strong> for its current
          machine-readable surface. This result was measured live, not inferred
          from a directory listing.
        </p>

        <div className="score-grid">
          <section>
            <div className="eyebrow">OVERALL</div>
            <h2>{report.health.status.toUpperCase()}</h2>
            <p>{report.health.reasons.length ? report.health.reasons.join(", ") : "No blocking health reason detected."}</p>
          </section>
          <section>
            <div className="eyebrow">DISCOVERY</div>
            <h2>{report.snapshot.readiness.grade} · {report.snapshot.readiness.score}/100</h2>
            <p>{missing.length ? `${missing.length} discovery/readiness gap(s) detected.` : "Current discovery checks passed."}</p>
          </section>
          <section>
            <div className="eyebrow">MCP</div>
            <h2>{report.snapshot.mcp ? (report.snapshot.mcp.compatible ? "COMPATIBLE" : "CHECK FAILED") : "NOT SUPPLIED"}</h2>
            <p>
              {report.snapshot.mcp
                ? `${report.snapshot.mcp.toolCount ?? 0} tool(s) observed.`
                : "Add your MCP endpoint for a real initialize + tools/list check."}
            </p>
          </section>
          <section>
            <div className="eyebrow">X402</div>
            <h2>{report.snapshot.x402 ? (report.snapshot.x402.status === 402 && report.snapshot.x402.parseable ? "CHALLENGE OBSERVED" : "CHECK FAILED") : "NOT SUPPLIED"}</h2>
            <p>
              {report.snapshot.x402
                ? `HTTP ${report.snapshot.x402.status}; ${report.snapshot.x402.paymentOptions?.length ?? (report.snapshot.x402.scheme ? 1 : 0)} payment option(s); ${report.snapshot.x402.network ?? "network unknown"}.`
                : "Add a GET-safe paid endpoint to verify the live payment challenge."}
            </p>
          </section>
        </div>

        {report.snapshot.x402?.paymentOptions ? (
          <section>
            <h2>Observed payment options</h2>
            <ul>
              {report.snapshot.x402.paymentOptions.map((option, index) => (
                <li key={index}>
                  <strong>{option.scheme ?? "Unknown scheme"}</strong> · {option.network ?? "unknown network"} · {option.amountAtomic ?? "unknown"} atomic units
                </li>
              ))}
            </ul>
            <p>These are unpaid payment challenges, not proof of successful fulfillment or settlement. Managed monitoring fingerprints each listed option.</p>
          </section>
        ) : null}

        {missing.length > 0 ? (
          <section>
            <h2>Highest-priority gaps</h2>
            <ul>
              {missing.slice(0, 5).map((item) => (
                <li key={item.id}><strong>{item.id}</strong>: {item.note}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <div className="eyebrow">KEEP THIS FROM BREAKING</div>
          <h2>Turn this snapshot into recurring managed monitoring.</h2>
          <p>
            The $19 managed monitor reruns this contract on a recurring schedule for 30 days, with a target hourly cadence; scheduler delays can occur,
            records drift, and keeps a durable status record. It stores no
            wallet keys or customer credentials.
          </p>
          <ManagedCheckout requestBody={managedBody} monitorId={report.monitorId} />
          <p><Link href="/monitor">Check another service</Link></p>
        </section>

        <section>
          <h2>Share this check</h2>
          <p>
            This page URL contains only the public endpoints you supplied, so
            you can send it to a teammate or keep it with a launch checklist.
            Reopening it reruns the checks against the current service.
          </p>
          <p><code>Monitor ID: {report.monitorId}</code></p>
        </section>
      </main>
    );
  } catch (error) {
    return (
      <main>
        <div className="eyebrow">MONITOR REQUEST COULD NOT RUN</div>
        <h1>That target could not be checked.</h1>
        <p className="lead">
          {error instanceof Error ? error.message : "Invalid monitor request."}
        </p>
        <p className="actions">
          <Link className="button" href="/monitor">Try another public URL</Link>
        </p>
      </main>
    );
  }
}
