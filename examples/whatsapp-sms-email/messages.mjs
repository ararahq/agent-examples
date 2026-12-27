// Server-side example. No default transport, environment access or automatic retries.
const endpoint = "https://api.ararahq.io/v1/messages";
const day = 86_400_000;
const phone = /^\+[1-9]\d{1,14}$/;
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validId = /^[a-zA-Z0-9_-]{1,128}$/;
const states = new Set(["queued", "sending", "sent", "delivered", "read", "failed"]);

function receipt(order) {
  const { emailAddress, paidCents, id } = order;
  if (typeof emailAddress !== "string" || emailAddress.length > 254 || !email.test(emailAddress))
    throw new Error("Invalid email address");
  if (order.paid !== true || !Number.isSafeInteger(paidCents) || paidCents < 0)
    throw new Error("Confirmed payment required");
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  return {
    channel: "email", receiver: emailAddress, subject: "Receipt for order " + id,
    body: "Payment received: " + amount.format(paidCents / 100) + ". Thank you!",
  };
}

// order is a trusted server-side snapshot for one operation, never model output.
export function prepare(order, now = Date.now()) {
  if (typeof order?.id !== "string" || !validId.test(order.id)) throw new Error("Invalid order");
  if (order.authorized !== true) throw new Error("Missing channel permission");
  const { channel, phoneNumber: receiver, lastInboundMs } = order;
  if (channel === "email") return receipt(order);
  if (channel !== "whatsapp" && channel !== "sms") throw new Error("Unsupported channel");
  if (typeof receiver !== "string" || !phone.test(receiver)) throw new Error("Invalid phone number");
  if (channel === "whatsapp" && (!Number.isSafeInteger(lastInboundMs) ||
      !Number.isSafeInteger(now) || lastInboundMs > now || now - lastInboundMs >= day))
    throw new Error("No open WhatsApp window");
  if (order.ready !== true) throw new Error("Order is not ready");
  return { channel, receiver, body: "Order " + order.id + " is ready for pickup." };
}

async function readAcceptance(response, channel) {
  if (response.status !== 202) {
    const error = new Error("Arara did not return HTTP 202");
    error.status = response.status;
    if (response.status === 429) error.retryAfter = response.headers.get("Retry-After");
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (typeof data?.id !== "string" || !data.id.trim() || data.live !== false ||
      data.channel !== channel || !states.has(data.status)) throw new Error("Invalid test response");
  return { id: data.id, channel, status: data.status, live: false };
}

export async function submitForTest(order, { testKey, fetchImpl, now } = {}) {
  if (typeof fetchImpl !== "function") throw new Error("Supply an explicit fetch implementation");
  if (typeof testKey !== "string" || !/^arara_test_[A-Za-z0-9_-]+$/.test(testKey))
    throw new Error("Test key required");
  const body = prepare(order, now);
  if (typeof order.operationId !== "string" || !validId.test(order.operationId))
    throw new Error("Invalid operation ID");
  const response = await fetchImpl(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: "Bearer " + testKey,
      "Content-Type": "application/json",
      "Idempotency-Key": order.operationId,
    },
    body: JSON.stringify(body),
  });
  return readAcceptance(response, body.channel);
}
