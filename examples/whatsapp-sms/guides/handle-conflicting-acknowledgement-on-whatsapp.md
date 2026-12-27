# Handle a conflicting acknowledgement on WhatsApp

Simulate a delivery notice for order 1042 via WhatsApp. After acceptance, send a second acceptance with a different message ID within 5 seconds. Observe that the state rejects the second ID and keeps the first delivery status. Use the existing test that checks for a reconcile error on a mismatched ID. The decision is to preserve the original queued status and not to update to delivered unless the ID matches.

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
