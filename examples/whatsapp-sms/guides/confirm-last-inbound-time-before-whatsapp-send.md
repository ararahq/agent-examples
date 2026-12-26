# Confirm last inbound time before WhatsApp send

Imagine a customer picked WhatsApp but the last inbound message is older than 24 hours. The example stops and does not send. Run the test with a timestamp beyond the limit. Observe the error about the window. Decide to ask for a new inbound or pick another channel after checking consent for that channel.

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
