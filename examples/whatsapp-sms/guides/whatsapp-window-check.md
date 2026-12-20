# WhatsApp window check before send

Ensure the WhatsApp chat window is open before sending a delivery notice. Simulate an order where the customer chose WhatsApp but the last inbound message is older than 24 hours. Observe that the send request throws an error and the channel remains undefined. Confirm that no fallback to SMS occurs and the example stops, respecting the closed window state.

## Reproduce the example

From [the delivery example](../README.md), run these commands with Node.js 22 or newer.

```sh
node delivery.mjs whatsapp
node --test delivery.test.mjs
```

Look for a final delivery state of `delivered` and an inbound count of one.
The simulation runs offline with synthetic data. Its state lasts for one process.
