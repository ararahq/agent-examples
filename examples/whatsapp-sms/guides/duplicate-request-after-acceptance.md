# Detect a duplicate request after acceptance while preserving delivery status

Preserve the stored delivery status when a duplicate job occurs after acceptance. Use order 1042 with WhatsApp as the channel. Simulate an accepted message with ID 'out-123' and status 'queued'. Send the same request again immediately. Observe that the second response returns the stored state 'queued' and does not create a new message. Confirm that the delivery status remains unchanged and no new outbound request is issued. This validates that the system handles duplicate jobs correctly without altering the existing delivery state.

## Run the offline checks

From [the delivery example directory](../README.md), run the test suite with Node.js 22 or later. It checks both successful deliveries and cases where the application must stop before sending.

```sh
node --test delivery.test.mjs
```

## Compare with a successful delivery

This separate demo always starts with valid consent and a fictional customer. It illustrates a successful delivery even when the guide above describes a blocked request.

```sh
node delivery.mjs whatsapp
```

Only the demo should end with `delivery: 'delivered'` and `inboundCount: 1`. Neither command sends a real message.
