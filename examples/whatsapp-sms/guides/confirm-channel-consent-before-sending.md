# Confirm channel consent before sending

Ensure the customer has granted consent for the specific channel before sending a message. Simulate a scenario where consent is missing for WhatsApp but present for SMS. Observe that the WhatsApp send request throws an error citing consent, while SMS proceeds. This decision uses existing test evidence from the test labeled 'no defaults, implied consent or cross-channel consent'. The precise time boundary is irrelevant here as consent absence is the failure case.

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
