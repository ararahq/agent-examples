# AraraHQ • One delivery notice via WhatsApp or SMS

Order 1042 is out for delivery. The customer chose **one channel** for updates. This example builds the AraraHQ `POST /v1/messages` request and simulates acceptance, a duplicate job, delivery and a customer response.

[What if WhatsApp times out?](./retries.md) Walk through an uncertain send before choosing a retry.

Use Node.js 22 or later. Everything runs offline with synthetic data. There are no dependencies, API keys or network calls.

## Run

From this folder, choose either example. Each invocation starts a new in-memory simulation.

| Customer's preference | Command |
| --- | --- |
| WhatsApp | `node delivery.mjs whatsapp` |
| SMS | `node delivery.mjs sms` |

Run the checks with `node --test delivery.test.mjs`.

## Follow a single notification

1. **Select the channel.** The fixture supplies the customer's explicit preference and consent for that channel. Missing consent blocks the request. For WhatsApp text, the last verified inbound message for this account, sender and recipient must be less than 24 hours old. An unknown or closed window stops the example. An approved WhatsApp template requires a separate review. The code never changes channels automatically.
2. **Prepare the request.** Both channels use JSON with `channel`, `receiver` and `body`. The receiver is a plain E.164 number. The full endpoint is `https://api.ararahq.io/v1/messages`. The account supplies the default sender. The operation key is `order-1042-out-for-delivery-v1`. Keep the same key and identical body on an immediate retry after an uncertain outcome. This example allows less than one minute as a local retry policy and rechecks consent and the window.
3. **Record the acceptance.** A simulated HTTP 202 records the outbound message ID and its current status. Here it starts as `queued`. Duplicate jobs return the stored state without creating another request, including after a delivery failure.
4. **Track delivery.** A matching `message.status_updated` event changes delivery to `delivered` or `failed`. Older progress events cannot undo a delivery.
5. **Track replies separately.** On a reply-enabled route, `message.received` has its own message ID. The example counts unique inbound messages for the matched conversation. Associate a reply with an order using your own records before changing delivery instructions.

## Boundaries for a real integration

The fixture assumes a single account and customer. The simulated WhatsApp route uses a fictional account number. For SMS, the test sender and the destination of a simulated inbound message are both the label `sms`. Confirm route support before use. Obtain consent and the last inbound time from trusted records. Never take consent from a command-line argument.

The in-memory guard ends when the process exits. In a service, atomically reserve the operation in durable storage before sending. Save its request, outbound ID and status across workers and restarts. Reconcile uncertain outcomes and HTTP 409 conflicts before doing anything else. Inspect a failure's error code before considering another operation. Honor Retry-After on HTTP 429.

This example omits authentication and webhook transport. Only feed verified events to `onVerifiedEvent`. Verify signatures on the original bytes upstream, validate account and environment, persist and deduplicate deliveries, and buffer events arriving before acceptance. Real integrations should handle all supported statuses and possible inbound routes.

See the AraraHQ guides for [WhatsApp](https://ararahq.io/guides/whatsapp) and [SMS](https://ararahq.io/guides/sms).

## Delivery guides

- [WhatsApp window check before send](./guides/whatsapp-window-check.md)
- [Confirm channel consent before sending](./guides/confirm-channel-consent-before-sending.md)
- [Detect a duplicate request after acceptance while preserving delivery status](./guides/duplicate-request-after-acceptance.md)
- [Confirm last inbound time before WhatsApp send](./guides/confirm-last-inbound-time-before-whatsapp-send.md)
- [Handle a conflicting acknowledgement on WhatsApp](./guides/handle-conflicting-acknowledgement-on-whatsapp.md)
