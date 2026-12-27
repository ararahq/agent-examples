# WhatsApp, SMS and email for AI agents with AraraHQ

## One API for WhatsApp replies, SMS and email receipts

[Run the three-channel Node.js example](./examples/whatsapp-sms-email/). A store replies to a WhatsApp question, sends an opted-in pickup text and emails a receipt for a confirmed payment. The app prepares a separate `POST /v1/messages` request for each customer. The tests use a fake fetch and need no account, API key or packages.

```sh
node --test examples/whatsapp-sms-email/messages.test.mjs
```

## Delivery updates via WhatsApp or SMS

[Run a Node.js delivery example](./examples/whatsapp-sms/) with one API, simulated webhooks and no account. Follow one order from a customer’s channel preference through a duplicate job, delivery and reply. See [what to do if WhatsApp times out](./examples/whatsapp-sms/retries.md) before considering SMS.

```sh
node examples/whatsapp-sms/delivery.mjs whatsapp
node examples/whatsapp-sms/delivery.mjs sms
```

## Pickup previews for OpenAI and Claude

A shopper asks, “Can you text me when my order is ready?” The agent requests an SMS preview. Your application checks the order, verifies permission, and prepares the notice. The customer's phone number stays out of the tool result.

Use **Node.js 22 or newer** with a local copy of [this repository](https://github.com/ararahq/agent-examples). No packages, accounts, or API keys are required.

```sh
node demo.mjs
node --test
```

Both commands work offline. [Fixtures](./fixtures.mjs) simulate an OpenAI Responses function call for SMS and a Claude Messages tool call for email. Both tools support both channels. The examples use fictional contacts and make no network requests.

## Give the agent one decision

Use [`openaiTool` or `claudeTool`](./tools.mjs) in your model request's `tools` array. The only argument to `prepare_pickup_notice` is `channel`. The demo loads a fictional order. In your app, look it up from the authenticated session. The tool checks that the order is ready and that the customer approved this channel.

```js
import { preview } from "./tools.mjs";
import { openaiCall, smsOrder } from "./fixtures.mjs";

const { message, result } = preview(openaiCall, smsOrder);
```

- **OpenAI Responses.** Pass a `function_call` item from `response.output`. The returned `result` is a `function_call_output` item linked by `call_id`. Include it in the next input with the previous response context. [Function calling guide](https://developers.openai.com/api/docs/guides/function-calling)
- **Claude Messages.** Try `preview(claudeCall, emailOrder)` with the other two fixtures. In your app, pass a `tool_use` block from `response.content`. Keep the assistant content intact, then put the corresponding `tool_result` blocks first in the next user message. [Claude tool use guide](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)

Return only `result` to the model. It says `preview_only` and `sent: false`. Process each call separately. If validation fails, report a concise tool error without exposing contact data.

## Inspect the Arara request

Keep `message` on your server. For the SMS fixture it contains the following JSON for `POST /v1/messages`.

```json
{
  "channel": "sms",
  "receiver": "+12025550167",
  "body": "Your order is ready. Bring your confirmation email to the pickup counter."
}
```

| Channel | Destination | Content |
| --- | --- | --- |
| [SMS](https://ararahq.io/guides/sms) | E.164 phone number | `body` |
| [Email](https://ararahq.io/guides/email) | Email address | `subject` and plain-text `body` |

The email example omits the sender. Verify the default sender and any custom domain requirements for your account before testing.

## Test an Arara request in memory

[`submitForTest`](./arara.mjs) builds a native `Request`. It requires a test key and an explicitly supplied transport. [The tests](./examples.test.mjs) use a fake transport that checks the URL, headers and JSON entirely in memory. Neither command above reads credentials from your environment.

If you have [Arara access](https://ararahq.io/#acesso), confirm the endpoint and channel with your account team before connecting a server-side transport. Supply the test key from your server's secret store. The sample rejects live keys. For an authorized retry, reuse the same application event ID and payload. Check `retryAfter` on HTTP 429 and reconcile an uncertain outcome before trying again.

HTTP 202 means Arara accepted the request. Check `GET /v1/messages/{id}` for status before reporting delivery. The offline tests establish request formatting only. Route availability depends on your account and destination.

[Arara developer guides](https://ararahq.io/guides) · [Pricing by channel and country](https://ararahq.io/prices)
