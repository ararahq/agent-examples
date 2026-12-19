import { preview } from "./tools.mjs";

const url = "https://api.ararahq.io/v1/messages";
const timeoutMs = 10_000;

// Only application code can supply a transport and test key. No automatic retries.
export async function submitForTest(call, order, { testKey, transport }) {
  const { message } = preview(call, order);
  if (typeof transport !== "function") throw new Error("Provide an explicit transport");
  if (typeof testKey !== "string" || !/^arara_test_[a-zA-Z0-9_-]+$/.test(testKey)) {
    throw new Error("Test key required");
  }
  if (typeof order.eventId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(order.eventId)) {
    throw new Error("Invalid event ID");
  }
  const headers = {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + testKey,
    "Idempotency-Key": "pickup-" + order.eventId,
  };
  const request = new Request(url, {
    method: "POST", headers, body: JSON.stringify(message),
    redirect: "error", signal: AbortSignal.timeout(timeoutMs),
  });
  return receipt(await transport(request));
}

async function receipt(response) {
  if (response.status !== 202) {
    const error = new Error("Unexpected response from Arara");
    error.status = response.status;
    if (response.status === 429) error.retryAfter = response.headers.get("Retry-After");
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (typeof data?.id !== "string" || !data.id.trim()) throw new Error("Missing message ID");
  return { id: data.id, status: "accepted" };
}
