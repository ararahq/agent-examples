import test from "node:test";
import assert from "node:assert/strict";
import { preview, openaiTool, claudeTool } from "./tools.mjs";
import { openaiCall, claudeCall, smsOrder, emailOrder } from "./fixtures.mjs";
import { submitForTest } from "./arara.mjs";

const testKey = "arara_test_" + "fixture";
const submitSms = (transport, key = testKey, order = smsOrder) =>
  submitForTest(openaiCall, order, { testKey: key, transport });

test("both schemas expose only the channel", () => {
  assert.equal(openaiTool.strict, true);
  assert.deepEqual(openaiTool.parameters, claudeTool.input_schema);
  assert.deepEqual(Object.keys(openaiTool.parameters.properties), ["channel"]);
  assert.equal(openaiTool.parameters.additionalProperties, false);
  assert.deepEqual(openaiTool.parameters.required, ["channel"]);
  assert.deepEqual(openaiTool.parameters.properties.channel.enum, ["sms", "email"]);
});

test("OpenAI and Claude can each prepare both channels without exposing the recipient", () => {
  for (const order of [smsOrder, emailOrder]) {
    const input = { channel: order.approvedChannel };
    const a = preview({ ...openaiCall, arguments: JSON.stringify(input) }, order);
    const b = preview({ ...claudeCall, input }, order);
    assert.deepEqual(a.message, b.message);
    assert.equal(a.message.receiver, order.phone ?? order.email);
    assert.equal(a.message.channel, input.channel);
    assert.ok(a.message.body.length > 0 && a.message.body.length <= 1000);
    assert.equal("sender" in a.message, false);
    assert.equal("subject" in a.message, input.channel === "email");
    const status = JSON.stringify({ ...input, status: "preview_only", sent: false });
    assert.deepEqual(a.result, { type: "function_call_output", call_id: openaiCall.call_id, output: status });
    assert.deepEqual(b.result, { type: "tool_result", tool_use_id: claudeCall.id, content: status });
  }
});

test("invalid input and attempts to override the destination or copy fail closed", () => {
  for (const input of [null, false, {}, [], { channel: "voice" }, { channel: ["email"] },
    ...["receiver", "sender", "body", "subject"].map(key => ({ channel: "email", [key]: "override" }))]) {
    assert.throws(() => preview({ ...claudeCall, input }, emailOrder), /channel/);
  }
  for (const args of ["{broken", null, {}]) {
    assert.throws(() => preview({ ...openaiCall, arguments: args }, smsOrder), /JSON/);
  }
  assert.throws(() => preview({ ...openaiCall, id: "wrong", call_id: "" }, smsOrder), /call ID/);
  assert.throws(() => preview({ ...openaiCall, type: "text" }, smsOrder), /format/);
  assert.throws(() => preview({ ...claudeCall, name: "send" }, emailOrder), /tool/);
});

test("the application checks readiness, approved channel and contact", () => {
  assert.throws(() => preview(claudeCall, smsOrder), /authorized/);
  assert.throws(() => preview(openaiCall, { ...smsOrder, ready: false }), /authorized/);
  assert.throws(() => preview(openaiCall, { ...smsOrder, phone: "555" }), /contact/);
  assert.throws(() => preview(claudeCall, { ...emailOrder, email: null }), /contact/);
});

test("no implicit transport, live credential, or invalid event ID can reach HTTP", async () => {
  const forbidden = () => assert.fail("unexpected network request");
  await assert.rejects(submitSms(undefined), /transport/);
  for (const key of [null, "arara_live_fixture", "", "arara_test_x\nbad"]) {
    await assert.rejects(submitSms(forbidden, key), /Test key/);
  }
  for (const eventId of [null, "", "x\nbad", "a".repeat(129)]) {
    await assert.rejects(submitSms(forbidden, testKey, { ...smsOrder, eventId }), /event ID/);
  }
});

test("a fake transport checks the native request and returns acceptance only", async () => {
  for (const [call, order] of [[openaiCall, smsOrder], [claudeCall, emailOrder]]) {
    const transport = async request => {
      assert.equal(request.url, "https://api.ararahq.io/v1/messages");
      assert.equal(request.method, "POST");
      assert.equal(request.redirect, "error");
      assert.equal(request.headers.get("Content-Type"), "application/json");
      assert.equal(request.headers.get("Authorization"), "Bearer " + testKey);
      assert.equal(request.headers.get("Idempotency-Key"), "pickup-" + order.eventId);
      assert.deepEqual(await request.json(), preview(call, order).message);
      return Response.json({ id: "fixture", private: "omit" }, { status: 202 });
    };
    const result = await submitForTest(call, order, { testKey, transport });
    assert.deepEqual(result, { id: "fixture", status: "accepted" });
  }
});

test("errors preserve Retry-After and omit raw payloads", async () => {
  const headers = { "Retry-After": "3" };
  await assert.rejects(submitSms(() => new Response("", { status: 429, headers })),
    { status: 429, retryAfter: "3" });
  await assert.rejects(submitSms(() => new Response("", { status: 503 })), { status: 503 });
  for (const body of ["not JSON", "{}", '{"id":" "}']) {
    await assert.rejects(submitSms(() => new Response(body, { status: 202 })), /message ID/);
  }
});
