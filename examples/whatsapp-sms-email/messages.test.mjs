import { test } from "node:test";
import assert from "node:assert/strict";
import { prepare, submitForTest } from "./messages.mjs";

const now = Date.parse("2026-01-05T10:00:00Z");
const day = 86_400_000;
const testKey = "arara_test_fixture";
const whatsapp = {
  id: "1041", operationId: "reply-1041", channel: "whatsapp", authorized: true,
  phoneNumber: "+12025550141", ready: true, lastInboundMs: now - 60_000,
};
const sms = {
  id: "1042", operationId: "pickup-1042", channel: "sms", authorized: true,
  phoneNumber: "+12025550142", ready: true,
};
const email = {
  id: "1043", operationId: "receipt-1043", channel: "email", authorized: true,
  emailAddress: "alex@example.com", paid: true, paidCents: 4999,
};
const accepted = { id: "msg_fixture", channel: "sms", status: "queued", live: false };
const options = fetchImpl => ({ testKey, now, fetchImpl });

test("three separate orders use one endpoint, one auth scheme and three operation keys", async () => {
  const requests = [];
  async function fakeFetch(url, init) {
    const request = new Request(url, init);
    assert.equal(request.url, "https://api.ararahq.io/v1/messages");
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.headers.get("authorization"), "Bearer " + testKey);
    assert.equal(request.headers.get("content-type"), "application/json");
    const message = await request.json();
    requests.push({ key: request.headers.get("idempotency-key"), message });
    return Response.json({ ...accepted, id: "msg_" + requests.length, channel: message.channel }, { status: 202 });
  }
  for (const order of [whatsapp, sms, email]) {
    const result = await submitForTest(order, options(fakeFetch));
    assert.deepEqual(result, { id: "msg_" + requests.length, channel: order.channel, status: "queued", live: false });
  }
  assert.deepEqual(requests, [
    { key: "reply-1041", message: { channel: "whatsapp", receiver: "+12025550141", body: "Order 1041 is ready for pickup." } },
    { key: "pickup-1042", message: { channel: "sms", receiver: "+12025550142", body: "Order 1042 is ready for pickup." } },
    { key: "receipt-1043", message: { channel: "email", receiver: "alex@example.com", subject: "Receipt for order 1043", body: "Payment received: $49.99. Thank you!" } },
  ]);
});

test("free-form WhatsApp replies stop at exactly 24 hours", () => {
  assert.equal(prepare({ ...whatsapp, lastInboundMs: now - day + 1 }, now).channel, "whatsapp");
  for (const time of [undefined, now + 1, now - day, now - day - 1]) {
    assert.throws(() => prepare({ ...whatsapp, lastInboundMs: time }, now), /window/);
  }
  assert.throws(() => prepare(whatsapp, NaN), /window/);
});

test("invalid or unauthorized operations never reach fetch or fall back to another channel", async () => {
  let attempts = 0;
  const opts = options(() => { attempts++; });
  for (const order of [sms, email, whatsapp]) {
    await assert.rejects(submitForTest({ ...order, authorized: false }, opts), /permission/);
  }
  for (const patch of [{ id: "a\nb" }, { ready: false }, { operationId: "" }, { phoneNumber: "123" }, { channel: "chat" }]) {
    await assert.rejects(submitForTest({ ...sms, ...patch }, opts), /Invalid|not ready|Unsupported/);
  }
  for (const patch of [{ paid: false }, { paidCents: 0.5 }, { paidCents: -5 }, { emailAddress: "x" }]) {
    await assert.rejects(submitForTest({ ...email, ...patch }, opts), /payment|email/);
  }
  await assert.rejects(submitForTest(sms, { ...opts, testKey: "wrong" }), /Test key/);
  await assert.rejects(submitForTest(sms), /explicit fetch/);
  assert.equal(attempts, 0);
});

test("rejects live, malformed, or mismatched responses even after a 202", async () => {
  for (const patch of [{ id: "" }, { live: true }, { channel: "email" }, { status: "unknown" }]) {
    const fetch = async () => Response.json({ ...accepted, ...patch }, { status: 202 });
    await assert.rejects(submitForTest(sms, options(fetch)), /Invalid test response/);
  }
  await assert.rejects(submitForTest(sms, options(async () => new Response("?", { status: 202 }))), /Invalid/);
});

test("keeps Retry-After without retrying or disclosing a response body", async () => {
  let attempts = 0;
  const fetch = async () => {
    attempts++;
    return new Response("private", { status: 429, headers: { "Retry-After": "15" } });
  };
  await assert.rejects(submitForTest(sms, options(fetch)), { status: 429, retryAfter: "15", message: "Arara did not return HTTP 202" });
  assert.equal(attempts, 1);
  await assert.rejects(submitForTest(sms, options(async () => new Response(null, { status: 409 }))), { status: 409 });
});
