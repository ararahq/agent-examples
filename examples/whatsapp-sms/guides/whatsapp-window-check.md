# WhatsApp window check before send

Can an agent still send a free-form WhatsApp message exactly 24 hours after the customer last wrote? In this example, the answer is no. The application stops before it builds a request, even when the customer has also consented to SMS.

Run these checks from [the delivery example directory](../README.md) with Node.js 22 or later. Both use fictional data and run offline.

## Test a closed window

```sh
node --test --test-name-pattern="WhatsApp requires an open window" delivery.test.mjs
```

Look for one passing test. It checks that a missing, invalid, future or exactly 24-hour-old timestamp blocks a free-form reply. The channel stays unset. The same test also verifies that the window is still open one millisecond before the cutoff and closed at the cutoff.

The error is expected and caught by the test. If you need to reach the customer outside the window, review whether an approved WhatsApp template applies. The example never switches to SMS automatically.

## Simulate delivery with an open window

```sh
node delivery.mjs whatsapp
```

This separate run starts with a message received ten minutes ago. The final state shows `delivery: 'delivered'` and `inboundCount: 1`. Both events are simulated. No real message leaves your machine.
