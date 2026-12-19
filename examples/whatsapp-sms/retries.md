# A WhatsApp request timed out. Should the agent send an SMS?

For the delivery notice in [this example](./README.md), keep the original channel. The customer asked for one WhatsApp update. A timeout tells the app that it missed the response. The customer may already have the message.

Imagine two workers handling order 1042. The first prepares the WhatsApp request. The second sees the same job ten seconds later. If it creates an SMS with a new key, both messages can arrive.

## Decide from the evidence

| What the app knows | Next action in this example |
| --- | --- |
| The response is missing | Keep the operation pending. Recheck consent and the WhatsApp window. An immediate retry must reuse the same key and request body. |
| The API returned HTTP 202 | Save the message ID and wait for a status update. A duplicate job returns the saved state. |
| The delivery event says `failed` | Inspect the error. A different channel requires its own authorization and a separate decision. |
| A reply arrives twice | Record its inbound message ID once. The outbound delivery state stays independent. |

## Reproduce the timeout offline

Run this from the example directory with Node.js 22 or newer. The first call builds the request. We simulate a lost response by withholding the acknowledgement.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { deliveryNotice, example } from './delivery.mjs';

const job = deliveryNotice('1042');
const { choice, response } = example('whatsapp');
const first = job.prepare(choice).request;

assert.throws(() => job.prepare(example('sms').choice), /locked/);
const retry = job.prepare({ ...choice, now: choice.now + 10_000 }).request;
assert.deepEqual(retry, first);
job.accepted(202, response);
assert.equal(job.prepare(choice).accepted.messageId, response.id);
console.log('Same WhatsApp request. No SMS. Saved the acceptance.');
JS
```

The demo keeps one job in memory and allows retries for less than a minute. That limit belongs to the example. In a service with two workers, reserve the operation atomically in durable storage before calling the API. Save the request and acknowledgement there. Reconcile unresolved attempts before changing channels.

For the other cases, run `node --test delivery.test.mjs`. The fixtures exercise duplicate replies and late delivery events without using a real recipient.
