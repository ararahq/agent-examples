// Offline simulation. This module only builds request objects and consumes local fixtures.
import { pathToFileURL } from 'node:url';

const accountId = 'acc_example';
const receiver = '+12025550167';
const senderFor = channel => channel === 'sms' ? 'sms' : '+12025550148';
const day = 86_400_000;
const stages = ['queued', 'sending', 'sent', 'delivered', 'read'];

export function deliveryNotice(orderId) {
  if (!/^[0-9]{1,20}$/.test(String(orderId))) throw new Error('Invalid order ID');
  const operation = `order-${orderId}-out-for-delivery-v1`;
  let request, messageId, firstAttempt;
  let delivery = 'unsent';
  const inbound = new Set();
  const state = () => ({ operation, channel: request?.body.channel, messageId, delivery, inboundCount: inbound.size });

  function prepare({ channel, consent, now, lastWhatsAppInbound } = {}) {
    if (messageId) return { accepted: state() };
    if (!['sms', 'whatsapp'].includes(channel)) throw new Error('Choose whatsapp or sms');
    if (consent?.[channel] !== true) throw new Error('Missing consent for this channel');
    if (request && request.body.channel !== channel) throw new Error('Channel locked for this operation');
    if (!Number.isSafeInteger(now)) throw new Error('Invalid clock');
    if (channel === 'whatsapp' && (!Number.isSafeInteger(lastWhatsAppInbound) ||
        lastWhatsAppInbound > now || now - lastWhatsAppInbound >= day)) {
      throw new Error('WhatsApp window closed or unknown. Review approved templates.');
    }
    // Local policy for uncertain outcomes. Reconcile older attempts before doing anything else.
    if (request && (now < firstAttempt || now - firstAttempt >= 60_000)) throw new Error('Reconcile first');
    firstAttempt ??= now;
    request ??= Object.freeze({
      method: 'POST', path: '/v1/messages',
      headers: Object.freeze({ 'Content-Type': 'application/json', 'Idempotency-Key': operation }),
      body: Object.freeze({ channel, receiver, body: `Order ${orderId} is out for delivery.` }),
    });
    delivery = 'pending';
    return { request };
  }

  function advance(status) {
    if (delivery === 'failed' || delivery === 'read') return;
    if (status === 'failed' && delivery !== 'delivered') delivery = 'failed';
    if (stages.indexOf(status) > stages.indexOf(delivery)) delivery = status;
  }

  function accepted(code, data) {
    if (!request || code !== 202 || data?.live !== false || data.direction !== 'outbound' ||
        data.channel !== request.body.channel || data.receiver !== receiver ||
        data.sender !== senderFor(request.body.channel) ||
        typeof data.id !== 'string' || !data.id.trim() || (messageId && data.id !== messageId)) {
      throw new Error('Unexpected acceptance. Reconcile first.');
    }
    messageId = data.id;
    advance(data.status);
    return state();
  }

  // Only call with verified, account-scoped webhook events. No order changes on inbound text.
  function onVerifiedEvent({ event, accountId: account, data } = {}) {
    if (!messageId || account !== accountId || data?.live !== false ||
        data.channel !== request.body.channel) return;
    if (event === 'message.status_updated' && data.id === messageId) advance(data.status);
    if (event === 'message.received' && data.from === receiver && data.to === senderFor(request.body.channel) &&
        typeof data.id === 'string' && data.id.trim() && data.id !== messageId) inbound.add(data.id);
  }
  return { prepare, accepted, onVerifiedEvent, state };
}

// Synthetic excerpts. The account has one default test sender per channel.
export function example(channel) {
  const common = { channel, live: false };
  const sender = senderFor(channel);
  const response = { ...common, id: 'msg_out', direction: 'outbound', receiver, sender, status: 'queued' };
  const now = Date.parse('2026-01-15T13:00:00Z');
  return {
    choice: { channel, consent: { [channel]: true }, now, lastWhatsAppInbound: now - 600_000 },
    response,
    delivered: { event: 'message.status_updated', accountId, data: { ...common, id: response.id, status: 'delivered' } },
    reply: { event: 'message.received', accountId, data: { ...common, id: 'msg_in', from: receiver, to: sender,
      type: 'text', body: 'Can you leave it at the front desk?' } },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const channel = process.argv[2];
  if (!['whatsapp', 'sms'].includes(channel) || process.argv.length !== 3) {
    console.error('Choose one channel. Run node delivery.mjs whatsapp or node delivery.mjs sms.');
    process.exitCode = 1;
  } else {
    const notice = deliveryNotice('1042');
    const { choice, response, delivered, reply } = example(channel);
    console.log('Offline request', JSON.stringify(notice.prepare(choice).request, null, 2));
    console.log('Simulated 202', notice.accepted(202, response));
    console.log('Duplicate job', notice.prepare(choice));
    notice.onVerifiedEvent(delivered);
    console.log('Delivery update', notice.state());
    notice.onVerifiedEvent(reply);
    console.log('Separate inbound message', notice.state());
  }
}
