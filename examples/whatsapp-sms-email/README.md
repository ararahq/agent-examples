# WhatsApp replies, SMS and email receipts for a Node.js agent

Three customers, three independent notifications, one Arara API. The app selects the recipient and verifies permission. The agent never receives credentials or chooses a phone number. This example uses the account's default senders.

## Try it offline

Use Node.js 22 or later. From the repository root, run:

```sh
node --test examples/whatsapp-sms-email/messages.test.mjs
```

The [tests](messages.test.mjs) supply a fake fetch, a dummy test key and a fixed clock. There are no packages to install. No traffic goes to an API. A passing test checks request construction and the handling of synthetic responses. It does not establish route availability or delivery.

## What goes over the wire

The [adapter](messages.mjs) prepares **one request per authorized operation**. Your server owns the API key and generates a unique operation ID. On an authorized retry, keep the key and JSON identical.

```http
POST https://api.ararahq.io/v1/messages
Authorization: Bearer <server-side-test-key>
Content-Type: application/json
Idempotency-Key: reply-1041
```

**WhatsApp reply** · The customer asked about an order one minute ago. For free-form text, check the last verified inbound message for that conversation. At 24 hours the example stops. A template needs separate approval.

```json
{"channel":"whatsapp","receiver":"+12025550141","body":"Order 1041 is ready for pickup."}
```

**SMS** · A different customer opted into pickup texts. Use operation ID `pickup-1042`.

```json
{"channel":"sms","receiver":"+12025550142","body":"Order 1042 is ready for pickup."}
```

**Email** · The store has a confirmed payment in USD cents and permission to email a receipt. Use operation ID `receipt-1043`.

```json
{"channel":"email","receiver":"alex@example.com","subject":"Receipt for order 1043","body":"Payment received: $49.99. Thank you!"}
```

## Connect your server

Arara is in early access. [Request access](https://ararahq.io/#acesso) and confirm your account, destination and enabled senders. Check [US SMS registration](https://ararahq.io/guides/us-sms-senders-a2p-10dlc), [WhatsApp setup](https://ararahq.io/guides/meta) and your [email domain](https://ararahq.io/guides/domain). If you need immediate production access, check activation timelines before choosing a provider.

For an approved test account, your backend can supply its test key and native fetch to `submitForTest`. That would make a network call. The example has no default transport and rejects live keys. Keep credentials on your server. Build the order snapshot from trusted records, recheck channel permission and atomically reserve the operation before dispatch. Treat `authorized` as the result of your own check, never a model argument.

HTTP 202 means accepted for processing. Store the returned ID and check `live: false` for a test request. Track delivery from verified `message.status_updated` events using `data.id` and `data.status`. A customer reply is a separate `message.received` event. Reconcile unknown outcomes before trying again. On 429, respect `Retry-After`. The example never switches channels automatically.

[OpenAPI](https://ararahq.io/openapi.json) · [Country pricing](https://ararahq.io/prices) · [Webhook and retry simulation](../whatsapp-sms/)
