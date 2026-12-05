import "server-only";
import { after } from "next/server";

/**
 * Wakes the hosted agent worker so queued work starts now, not at its next scheduled run.
 *
 * It runs after the response is sent and keeps the request open while the worker drains the
 * queue, which also keeps a host that sleeps idle services awake for the work. The token only
 * lets the caller ask the worker to process work that is already queued and permitted; it
 * reads nothing and changes nothing itself. A failure only means the scheduled run picks the
 * work up instead.
 */
export function kickAgents(): void {
  const url = process.env.AGENT_API_URL;
  const token = process.env.AGENT_DRAIN_TOKEN;
  if (!url || !token) return;
  after(async () => {
    try {
      await fetch(new URL("/internal/drain", url), {
        method: "POST",
        headers: { "X-Drain-Token": token },
        signal: AbortSignal.timeout(290_000),
      });
    } catch {
      // The scheduled drain picks the work up.
    }
  });
}
