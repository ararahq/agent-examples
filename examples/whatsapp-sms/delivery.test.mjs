import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryNotice, example } from './delivery.mjs';

function setup(channel = 'whatsapp') {
  const notice = deliveryNotice('1042');
  const sample = example(channel);
  const { request } = notice.prepare(sample.choice);
  return { notice, request, ...sample };
}

for (const channel of ['whatsapp', 'sms']) {
  test(`${channel} uses the same API and one channel per operation`, () => {
    const { notice, request, choice } = setup(channel);
    assert.deepEqual(request, {
      method: 'POST', path: '/v1/messages',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'order-1042-out-for-delivery-v1' },
      body: { channel, receiver: '+12025550167', body: 'Order 1042 is out for delivery.' },
    });
    assert.equal(notice.prepare({ ...choice, now: choice.now + 500 }).request, request);
    assert.throws(() => { request.body.body = 'changed'; }, TypeError);
    assert.throws(() => notice.prepare({ ...choice, consent: {} }), /consent/);
    assert.throws(() => notice.prepare({ ...choice, now: choice.now + 60_000 }), /Reconcile/);
    assert.notEqual(deliveryNotice('1043').prepare(choice).request.headers['Idempotency-Key'], request.headers['Idempotency-Key']);
  });

  test(`${channel} preserves the first acceptance and separates delivery from replies`, () => {
    const { notice, choice, response, delivered, reply } = setup(channel);
    assert.equal(notice.accepted(202, response).delivery, 'queued');
    const replay = notice.prepare({ ...choice, channel: 'other', consent: {} });
    assert.equal(replay.request, undefined);
    assert.equal(replay.accepted.messageId, response.id);
    notice.onVerifiedEvent(reply);
    notice.onVerifiedEvent(reply);
    assert.equal(notice.state().inboundCount, 1);
    assert.equal(notice.state().delivery, 'queued');
    notice.onVerifiedEvent(delivered);
    notice.onVerifiedEvent({ ...delivered, data: { ...delivered.data, status: 'sent' } });
    assert.equal(notice.accepted(202, response).delivery, 'delivered');
    assert.throws(() => notice.accepted(202, { ...response, id: 'different' }), /Reconcile/);
    assert.equal(notice.state().messageId, response.id);
  });
}

test('no defaults, implied consent or cross-channel consent', () => {
  const { choice } = example('whatsapp');
  const notice = deliveryNotice(1042);
  assert.throws(() => notice.prepare(), /Choose/);
  assert.throws(() => notice.prepare({ ...choice, channel: 'email' }), /Choose/);
  for (const consent of [undefined, { sms: true }, { whatsapp: 'yes' }, { whatsapp: false }]) {
    assert.throws(() => notice.prepare({ ...choice, consent }), /consent/);
  }
  assert.equal(notice.state().delivery, 'unsent');
});

test('WhatsApp requires an open window even if SMS is enabled', () => {
  const { choice } = example('whatsapp');
  const notice = deliveryNotice(1042);
  for (const at of [undefined, NaN, choice.now + 1, choice.now - 86_400_000]) {
    assert.throws(() => notice.prepare({ ...choice, consent: { sms: true, whatsapp: true }, lastWhatsAppInbound: at }), /window/);
  }
  assert.equal(notice.state().channel, undefined);
  const near = { ...choice, lastWhatsAppInbound: choice.now - 86_399_999 };
  assert.ok(notice.prepare(near).request);
  assert.throws(() => notice.prepare({ ...near, now: choice.now + 1 }), /window/);
});

test('SMS can be selected independently', () => {
  const { choice } = example('sms');
  assert.ok(deliveryNotice(1042).prepare({ ...choice, lastWhatsAppInbound: undefined }).request);
});

test('no fallback on uncertain outcome or confirmed failure', () => {
  const { notice, response, delivered } = setup();
  const sms = example('sms').choice;
  assert.throws(() => notice.prepare(sms), /locked/);
  notice.accepted(202, response);
  notice.onVerifiedEvent({ ...delivered, data: { ...delivered.data, status: 'failed' } });
  assert.equal(notice.prepare(sms).accepted.delivery, 'failed');
  assert.equal(notice.prepare(sms).request, undefined);
});

test('reject unexpected acknowledgements and ignore unrelated events', () => {
  const { notice, response, delivered, reply } = setup();
  for (const patch of [{ live: true }, { channel: 'sms' }, { id: '' }, { direction: 'inbound' }, { receiver: 'other' }, { sender: 'other' }, { id: '   ' }]) {
    assert.throws(() => notice.accepted(202, { ...response, ...patch }), /Reconcile/);
  }
  assert.throws(() => notice.accepted(409, response), /Reconcile/);
  notice.accepted(202, response);
  for (const patch of [{ live: true }, { channel: 'sms' }, { id: 'other' }]) {
    notice.onVerifiedEvent({ ...delivered, data: { ...delivered.data, ...patch } });
  }
  notice.onVerifiedEvent({ ...reply, accountId: 'other' });
  for (const patch of [{ from: 'other' }, { to: 'other' }, { id: response.id }]) {
    notice.onVerifiedEvent({ ...reply, data: { ...reply.data, ...patch } });
  }
  assert.equal(notice.state().delivery, 'queued');
  assert.equal(notice.state().inboundCount, 0);
});

test('the test SMS route uses the label sms, while WhatsApp uses the account number', () => {
  for (const [channel, address] of [['sms', 'sms'], ['whatsapp', '+12025550148']]) {
    const { notice, response, reply } = setup(channel);
    assert.equal(response.sender, address);
    assert.equal(reply.data.to, address);
    notice.accepted(202, response);
    const wrongAddress = channel === 'sms' ? '+12025550148' : 'sms';
    notice.onVerifiedEvent({ ...reply, data: { ...reply.data, to: wrongAddress } });
    assert.equal(notice.state().inboundCount, 0);
    notice.onVerifiedEvent({ ...reply, data: { ...reply.data, to: address } });
    assert.equal(notice.state().inboundCount, 1);
  }
});
