// Dependency-free regression harness. Executes the real services with mocked Nest/Prisma boundaries.
// Run: node --test apps/api/test/whatsapp-connections.test.cjs (Node 24+).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const vm = require('node:vm');
const crypto = require('node:crypto');

function load(name, globals = {}) {
  let source = readFileSync(resolve(__dirname, '../src/modules/whatsapp', name + '.ts'), 'utf8');
  source = source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/@Injectable\(\)\s*/g, '').replace(/export /g, '');
  const className = name === 'whatsapp-connections.service' ? 'WhatsappConnectionsService' : name === 'whatsapp.service' ? 'WhatsappService' : 'WhatsappWebhookService';
  const code = stripTypeScriptTypes(source, { mode: 'transform' });
  const context = { ...crypto, Buffer, FormData, Blob, Uint8Array, fetch, console,
    BadRequestException: Error, ConflictException: Error, ForbiddenException: Error, NotFoundException: Error, ServiceUnavailableException: Error,
    MessageStatus: { SENT: 'SENT', DELIVERED: 'DELIVERED', READ: 'READ', FAILED: 'FAILED' },
    MessageType: { TEXT: 'TEXT' }, Logger: class { log() {} warn() {} }, ...globals };
  return vm.runInNewContext(code + `\n${className}`, context);
}
const Connections = load('whatsapp-connections.service');
const admin = { id: 'admin', organizationId: 'org-a', role: 'ADMIN' };
const dto = { name: 'Comercial', displayPhone: '+5534999999999', phoneNumberId: '123', businessAccountId: '456', graphApiVersion: 'v25.0', isActive: true, accessToken: 'private-token', appSecret: 'app-secret', verifyToken: 'verify-token-123456' };
function fixture() {
  const rows = [];
  const project = (r, select) => select ? Object.fromEntries(Object.keys(select).map(k => [k, r[k]])) : r;
  const db = { whatsappConnection: {
    async create({ data, select }) { const row = { id: `conn-${rows.length}`, ...data }; rows.push(row); return project(row, select); },
    async findFirst({ where }) { return rows.find(r => Object.entries(where).every(([k,v]) => r[k] === v)) ?? null; },
    async findMany({ where, select }) { return rows.filter(r => r.organizationId === where.organizationId).map(r => project(r, select)); },
    async update({ where, data, select }) { const r = rows.find(r => r.id === where.id); Object.assign(r,data); return project(r,select); },
  }, conversation: { async updateMany(query) { db.binding = query; return { count: 2 }; } } };
  const service = new Connections(db, { get: key => key === 'WHATSAPP_CREDENTIALS_KEY' ? 'ab'.repeat(32) : 'https://api.example.com' });
  return { service, db, rows };
}

test('stores secrets encrypted, returns only safe fields, keeps secrets on edit', async () => {
  const { service, rows } = fixture();
  const created = await service.save(admin, dto);
  assert.equal(created.accessTokenEncrypted, undefined);
  assert.ok(!rows[0].accessTokenEncrypted.includes(dto.accessToken));
  assert.equal((await service.credentials(created.id, 'org-a')).accessToken, dto.accessToken);
  const { accessToken, appSecret, verifyToken, ...edit } = dto;
  await service.save(admin, { ...edit, name: 'Suporte' }, created.id);
  assert.equal((await service.credentials(created.id)).accessToken, accessToken);
  assert.equal((await service.list(admin))[0].webhookUrl, `https://api.example.com/api/v1/webhooks/whatsapp/${created.id}`);
  assert.equal((await service.list(admin))[0].appSecretEncrypted, undefined);
});
test('blocks agents, cross-organization access, number replacement and disabled connections', async () => {
  const { service } = fixture();
  await assert.rejects(service.save({ ...admin, role: 'AGENT' }, dto));
  const c = await service.save(admin, dto);
  await assert.rejects(service.credentials(c.id, 'org-b'));
  await assert.rejects(service.save({ ...admin, organizationId: 'org-b' }, dto, c.id));
  await assert.rejects(service.save(admin, { ...dto, phoneNumberId: '999' }, c.id));
  await service.save(admin, { ...dto, isActive: false }, c.id);
  await assert.rejects(service.credentials(c.id));
});
test('verifies token and raw-body signatures, rejects missing/invalid signatures', async () => {
  const { service } = fixture(); const c = await service.save(admin, dto);
  assert.equal(await service.verifyToken(c.id, dto.verifyToken), true);
  assert.equal(await service.verifyToken(c.id, 'wrong'), false);
  const body = Buffer.from('{"message":"Olá"}');
  const signature = 'sha256=' + crypto.createHmac('sha256', dto.appSecret).update(body).digest('hex');
  assert.equal((await service.authenticateWebhook(c.id, body, signature)).id, c.id);
  await assert.rejects(service.authenticateWebhook(c.id, Buffer.from('{}'), signature));
  await assert.rejects(service.authenticateWebhook(c.id, body));
  await assert.rejects(service.authenticateWebhook(c.id, body, 'sha256=123'));
});
test('legacy binding only updates unbound history in the current organization', async () => {
  const { service, db } = fixture(); const c = await service.save(admin, dto);
  await service.bindLegacy(admin, c.id);
  assert.equal(db.binding.where.organizationId, 'org-a');
  assert.equal(db.binding.where.whatsappConnectionId, null);
  assert.equal(db.binding.data.whatsappConnectionId, c.id);
});
test('all outbound types use the selected number and token; no global fallback', async () => {
  const { service } = fixture();
  const a = await service.save(admin, dto);
  const b = await service.save(admin, { ...dto, phoneNumberId: '789', accessToken: 'second-token' });
  const calls = [];
  const Whatsapp = load('whatsapp.service', { fetch: async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ messages: [{ id: 'sent-id' }] }) }; } });
  const whatsapp = new Whatsapp({ get() {} }, service, { conversation: { findFirst: async () => ({ whatsappConnectionId: null }) } });
  await whatsapp.sendText(a.id, '555', 'hello');
  await whatsapp.sendMedia(b.id, { to: '555', type: 'IMAGE', mediaUrl: 'https://example.com/a.jpg' });
  await whatsapp.sendLocation(b.id, '555', { latitude: 1, longitude: 2 });
  await whatsapp.sendContact(b.id, '555', []);
  await whatsapp.sendTemplate(b.id, { to: '555', name: 'hello', languageCode: 'pt_BR' });
  await whatsapp.markIncomingAsRead(b.id, 'inbound');
  assert.ok(calls[0].url.endsWith('/123/messages'));
  assert.equal(calls[0].options.headers.Authorization, 'Bearer private-token');
  for (const call of calls.slice(1)) { assert.ok(call.url.endsWith('/789/messages')); assert.equal(call.options.headers.Authorization, 'Bearer second-token'); }
  await assert.rejects(whatsapp.forConversation('org-a', 'old-conversation'));
});
test('shared webhook routes by phone ID and rejects unknown numbers or another app secret', async () => {
  const Webhook = load('whatsapp-webhook.service');
  const connections = [
    { id: 'a', phoneNumberId: '111', organizationId: 'org-a', isActive: true, appSecret: 'same' },
    { id: 'b', phoneNumberId: '222', organizationId: 'org-a', isActive: true, appSecret: 'same' },
    { id: 'c', phoneNumberId: '333', organizationId: 'org-b', isActive: true, appSecret: 'other' },
  ];
  const webhook = new Webhook({ whatsappConnection: { findUnique: async ({ where }) => connections.find(c => c.phoneNumberId === where.phoneNumberId) } }, {}, {}, {}, {}, { credentials: async id => connections.find(c => c.id === id) });
  const received = []; webhook.handleInboundMessage = async (...args) => received.push(args);
  await webhook.handle({ entry: [{ changes: ['111','222','333','999'].map(phone => ({ value: { metadata: { phone_number_id: phone }, messages: [{ from: 'same-contact' }] } })) }] }, { id: 'a', appSecret: 'same' });
  assert.equal(received.length, 2); assert.equal(received[0][1], 'a'); assert.equal(received[1][1], 'b');
});
test('incoming conversation lookup and creation are scoped to the receiving connection', async () => {
  const Webhook = load('whatsapp-webhook.service'); const lookups = [], creates = [];
  const db = {
    message: { findUnique: async () => null, create: async () => ({ id: 'msg', createdAt: new Date() }) },
    contact: { upsert: async () => ({ id: 'contact', tags: [] }) },
    conversation: { findFirst: async q => { lookups.push(q.where); return null; }, create: async q => { creates.push(q.data); return { id: 'conv', status: 'OPEN' }; }, update: async () => ({ id: 'conv', contact: { tags: [] }, messages: [] }) },
  };
  const webhook = new Webhook(db, { emitToOrganization() {}, emitToConversation() {} }, { markIncomingAsRead: async () => {} }, { startAfterFirstInbound() {} }, {}, {});
  await webhook.handleInboundMessage('org-a', 'a', { id: 'm1', from: '555', type: 'text', text: { body: 'Hi' } });
  await webhook.handleInboundMessage('org-a', 'b', { id: 'm2', from: '555', type: 'text', text: { body: 'Hi' } });
  assert.equal(lookups[0].whatsappConnectionId, 'a'); assert.equal(lookups[1].whatsappConnectionId, 'b');
  assert.equal(creates[0].whatsappConnectionId, 'a'); assert.equal(creates[1].whatsappConnectionId, 'b');
});
test('status updates are scoped to organization and connection', async () => {
  const Webhook = load('whatsapp-webhook.service'); let where;
  const webhook = new Webhook({ message: { update: async query => { where = query.where; return null; } } }, {}, {}, {}, {}, {});
  await webhook.handleStatus('org-a', 'a', { id: 'm1', status: 'read' });
  assert.equal(where.organizationId, 'org-a'); assert.equal(where.conversation.whatsappConnectionId, 'a');
});

test('media download uses the message connection token for lookup and download', async () => {
  const { service } = fixture();
  const c = await service.save(admin, { ...dto, accessToken: 'media-token' });
  const calls = [];
  const Whatsapp = load('whatsapp.service', { fetch: async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ url: 'https://media.example.com/file' }), headers: new Headers({ 'content-type': 'image/jpeg' }), arrayBuffer: async () => new ArrayBuffer(2) };
  } });
  const whatsapp = new Whatsapp({}, service, { message: { findFirst: async () => ({ conversation: { whatsappConnectionId: c.id } }) } });
  const media = await whatsapp.downloadMedia('media-123');
  assert.equal(media.buffer.length, 2);
  assert.ok(calls[0].url.endsWith('/media-123'));
  assert.equal(calls[1].url, 'https://media.example.com/file');
  for (const call of calls) assert.equal(call.options.headers.Authorization, 'Bearer media-token');
});

test('missing encryption key and tampered stored ciphertext fail closed', async () => {
  const { service, db, rows } = fixture();
  const withoutKey = new Connections(db, { get() {} });
  await assert.rejects(withoutKey.save(admin, dto));
  const c = await service.save(admin, dto);
  const parts = rows[0].accessTokenEncrypted.split('.');
  parts[1] = Buffer.alloc(16).toString('base64'); rows[0].accessTokenEncrypted = parts.join('.');
  await assert.rejects(service.credentials(c.id));
});
