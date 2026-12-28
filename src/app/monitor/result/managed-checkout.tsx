"use client";

import { useState } from "react";
import {
  MANAGED_CHECKOUT_ORIGIN,
  MANAGED_CHECKOUT_PATH,
  MANAGED_CHECKOUT_USDC,
  checkManagedEnrollment,
  type managedCheckoutRequest,
  managedCheckoutStatusPath,
  obtainManagedQuote
} from "@/lib/managedMonitorCheckout";

export default function ManagedCheckout({
  requestBody,
  monitorId
}: {
  requestBody: ReturnType<typeof managedCheckoutRequest>;
  monitorId: string;
}) {
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof obtainManagedQuote>> | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [notice, setNotice] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [checkingStatus, setCheckingStatus] = useState(false);
  const requestJson = JSON.stringify(requestBody, null, 2);

  async function getQuote() {
    setQuoting(true);
    setQuote(null);
    setNotice("");
    try {
      setQuote(await obtainManagedQuote(requestBody));
    } catch {
      setNotice("Could not verify a live 19 USDC quote. No payment was sent.");
    } finally {
      setQuoting(false);
    }
  }

  async function checkStatus() {
    setCheckingStatus(true);
    setStatusNotice("");
    try {
      const result = await checkManagedEnrollment(monitorId);
      setStatusNotice(result === "not-active"
        ? "No active monitor found yet. If payment settled, enrollment may still be queued. Check again without paying again."
        : "Monitor record found. Open the latest status to see its state and last check.");
    } catch {
      setStatusNotice("Monitoring status is temporarily unavailable. Do not resubmit payment.");
    } finally {
      setCheckingStatus(false);
    }
  }

  async function copyRequest() {
    try {
      await navigator.clipboard.writeText(requestJson);
      setCopyNotice("Request copied.");
    } catch {
      setCopyNotice("Copy the JSON from the code block.");
    }
  }

  return (
    <>
      <p className="actions">
        <button type="button" className="button" onClick={getQuote} disabled={quoting}>
          {quoting ? "Checking quote…" : "Get a $19 quote for this service"}
        </button>
        <button type="button" className="button secondary" onClick={checkStatus} disabled={checkingStatus}>
          {checkingStatus ? "Checking status…" : "Check activation status"}
        </button>
      </p>
      <div role="status">
        {quote ? <p>Live unsigned quote: {MANAGED_CHECKOUT_USDC} USDC on {quote.networks.join(" or ")}. Nothing has been paid.</p> : null}
        {notice ? <p>{notice}</p> : null}
        {statusNotice ? <p>{statusNotice} <a href={managedCheckoutStatusPath(monitorId)}>Open raw status</a></p> : null}
      </div>
      <p>
        To activate, send this exact POST from your x402 payment client. Approve the 19 USDC on Base
        transaction there, not on this page. Standard card checkout is not available.
      </p>
      <pre><code>{`POST ${MANAGED_CHECKOUT_ORIGIN}${MANAGED_CHECKOUT_PATH}\nContent-Type: application/json\n\n${requestJson}`}</code></pre>
      <p className="actions">
        <button type="button" className="button secondary" onClick={copyRequest}>Copy request JSON</button>
        <span role="status">{copyNotice}</span>
      </p>
      <p className="fine-print">
        A successful payment response is queued, not yet active. Use the status check above or
        the statusUrl from your payment response. A not-active response can mean enrollment is
        still pending; check again without resubmitting payment.
      </p>
    </>
  );
}
