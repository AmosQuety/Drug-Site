import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { makeFakeSupabase } from './fakeSupabase.js';

const NOW = new Date('2026-12-24T10:00:00Z');
const ids = {
  admin: '00000000-0000-4000-8000-000000000001',
  supplier: '00000000-0000-4000-8000-000000000002',
  pending: '00000000-0000-4000-8000-000000000003',
  buyer: '00000000-0000-4000-8000-000000000004',
  sneaky: '00000000-0000-4000-8000-000000000005',
  fresh: '00000000-0000-4000-8000-000000000006',
  drug: '00000000-0000-4000-8000-0000000000d1',
};

const users = {
  'tok-admin': { id: ids.admin, email: 'a@x', app_metadata: { role: 'admin' }, user_metadata: {} },
  'tok-supplier': {
    id: ids.supplier,
    email: 's@x',
    app_metadata: { role: 'supplier', status: 'approved' },
    user_metadata: { business_name: 'Real Pharma', city: 'Mbarara', phone_number: '0700000000' },
  },
  'tok-pending': { id: ids.pending, email: 'p@x', app_metadata: { role: 'supplier', status: 'pending' }, user_metadata: {} },
  'tok-buyer': { id: ids.buyer, email: 'b@x', app_metadata: { role: 'buyer', status: 'approved' }, user_metadata: {} },
  // Set admin and approved in user_metadata, which any user can edit. Must not count.
  'tok-sneaky': { id: ids.sneaky, email: 'x@x', app_metadata: {}, user_metadata: { role: 'admin', status: 'approved' } },
  'tok-fresh': { id: ids.fresh, email: 'f@x', app_metadata: { provider: 'google' }, user_metadata: {} },
};

let server;
let base;
let fake;

before(async () => {
  fake = makeFakeSupabase({
    users,
    tableData: {
      Drugs: [{ id: ids.drug, user_id: ids.supplier, brand_name: 'Amoxil' }],
      Favorites: [{ user_id: ids.buyer }, { user_id: ids.buyer }],
      SupplierFollows: [{ buyer_id: ids.buyer }],
    },
    rpcData: { search_drugs: [{ id: ids.drug, brand_name: 'Amoxil' }] },
    failWrites: (q) => q.clientName === 'anon',
  });
  const app = createApp({
    supabaseUrl: 'http://fake',
    anonKey: 'anon',
    serviceRoleKey: 'service',
    allowedOrigins: 'https://ok.example',
    createClient: fake.createClient,
    now: () => NOW,
  });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const call = async (method, path, { token, body, headers = {} } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* CSV */ }
  return { status: res.status, json, text, headers: res.headers };
};

const listing = { brand_name: 'Panadol', generic_name: 'Paracetamol', strength: '500mg', dosage_form: 'Tablet', expiry_date: '2027-01-31' };

test('search uses the typo-tolerant search function', async () => {
  const r = await call('GET', '/api/search?query=amoxl');
  assert.equal(r.status, 200);
  assert.equal(r.json[0].brand_name, 'Amoxil');
  const rpc = fake.calls.find((c) => c.rpc === 'search_drugs');
  assert.deepEqual(rpc.args, { search_term: 'amoxl', max_results: 50 });
});

test('search needs a query', async () => {
  assert.equal((await call('GET', '/api/search')).status, 400);
});

test('health check answers', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
});

test('CORS only allows configured origins', async () => {
  const ok = await call('GET', '/api/health', { headers: { Origin: 'https://ok.example' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://ok.example');
  const bad = await call('GET', '/api/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('admin in user_metadata does not open admin routes', async () => {
  assert.equal((await call('GET', '/api/admin/suppliers', { token: 'tok-sneaky' })).status, 403);
  assert.equal((await call('GET', '/api/admin/suppliers', { token: 'tok-supplier' })).status, 403);
  assert.equal((await call('GET', '/api/admin/suppliers')).status, 401);
  assert.equal((await call('GET', '/api/admin/suppliers', { token: 'nope' })).status, 401);
});

test('real admin sees suppliers only', async () => {
  const r = await call('GET', '/api/admin/suppliers', { token: 'tok-admin' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.map((u) => u.id).sort(), [ids.supplier, ids.pending].sort());
});

test('pending supplier cannot add listings', async () => {
  const r = await call('POST', '/api/drugs', { token: 'tok-pending', body: listing });
  assert.equal(r.status, 403);
  assert.match(r.json.error, /waiting for approval/);
});

test('user_metadata role does not make someone a supplier', async () => {
  assert.equal((await call('POST', '/api/drugs', { token: 'tok-sneaky', body: listing })).status, 403);
});

test('approved supplier adds a listing as themselves, with profile details', async () => {
  const r = await call('POST', '/api/drugs', {
    token: 'tok-supplier',
    body: { ...listing, user_id: ids.buyer, wholesaler_name: 'Someone Else', hidden: false },
  });
  assert.equal(r.status, 201);
  const insert = fake.calls.filter((c) => c.op === 'insert' && c.table === 'Drugs').at(-1);
  assert.equal(insert.clientName, 'user:tok-supplier', 'write must go through the user client so RLS applies');
  const row = insert.payload[0];
  assert.equal(row.user_id, ids.supplier);
  assert.equal(row.wholesaler_name, 'Real Pharma');
  assert.equal(row.contact_method, '0700000000');
  assert.equal('hidden' in row, false);
});

test('expired stock cannot be listed', async () => {
  const r = await call('POST', '/api/drugs', { token: 'tok-supplier', body: { ...listing, expiry_date: '2026-01-01' } });
  assert.equal(r.status, 400);
});

test('updating someone else\'s listing gives 404', async () => {
  const other = '00000000-0000-4000-8000-0000000000d9';
  const r = await call('PATCH', `/api/drugs/${other}`, { token: 'tok-supplier', body: { availability: 'Low stock' } });
  assert.equal(r.status, 404);
});

test('supplier updates availability on their own listing', async () => {
  const r = await call('PATCH', `/api/drugs/${ids.drug}`, { token: 'tok-supplier', body: { availability: 'Low stock', user_id: ids.buyer } });
  assert.equal(r.status, 200);
  const upd = fake.calls.filter((c) => c.op === 'update' && c.table === 'Drugs').at(-1);
  assert.equal(upd.payload.availability, 'Low stock');
  assert.equal('user_id' in upd.payload, false);
  assert.equal(upd.payload.last_updated, NOW.toISOString());
});

test('bad ids are rejected before reaching the database', async () => {
  assert.equal((await call('DELETE', '/api/drugs/1%20or%201=1', { token: 'tok-supplier' })).status, 400);
});

test('a new account can pick buyer or supplier once, never admin', async () => {
  assert.equal((await call('POST', '/api/me/role', { token: 'tok-fresh', body: { role: 'admin' } })).status, 400);
  const r = await call('POST', '/api/me/role', { token: 'tok-fresh', body: { role: 'supplier', business_name: 'New Co', status: 'approved' } });
  assert.equal(r.status, 201);
  assert.deepEqual(r.json, { role: 'supplier', status: 'pending' });
  const upd = fake.userUpdates.at(-1);
  assert.deepEqual(upd.attrs.app_metadata, { role: 'supplier', status: 'pending' });
  assert.deepEqual(upd.attrs.user_metadata, { business_name: 'New Co' });
  assert.equal((await call('POST', '/api/me/role', { token: 'tok-buyer', body: { role: 'supplier' } })).status, 409);
});

test('approving a supplier sets app_metadata and shows their listings', async () => {
  const r = await call('PATCH', `/api/admin/suppliers/${ids.pending}/approve`, { token: 'tok-admin' });
  assert.equal(r.status, 200);
  assert.deepEqual(fake.userUpdates.at(-1), { id: ids.pending, attrs: { app_metadata: { status: 'approved' } } });
  const hide = fake.calls.filter((c) => c.op === 'update' && c.table === 'Drugs').at(-1);
  assert.equal(hide.clientName, 'admin');
  assert.deepEqual(hide.payload, { hidden: false });
});

test('rejecting hides listings, and only suppliers can be approved', async () => {
  await call('PATCH', `/api/admin/suppliers/${ids.supplier}/reject`, { token: 'tok-admin' });
  const hide = fake.calls.filter((c) => c.op === 'update' && c.table === 'Drugs').at(-1);
  assert.deepEqual(hide.payload, { hidden: true });
  assert.equal((await call('PATCH', `/api/admin/suppliers/${ids.buyer}/approve`, { token: 'tok-admin' })).status, 400);
});

test('buyer stats are counted with the admin client', async () => {
  const r = await call('GET', '/api/admin/buyers', { token: 'tok-admin' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.find((b) => b.id === ids.buyer).stats, { favorites: 2, following: 1 });
});

test('CSV export escapes values', async () => {
  const r = await call('GET', '/api/admin/export/suppliers', { token: 'tok-admin' });
  assert.equal(r.status, 200);
  assert.match(r.text.split('\n')[0], /^"Business Name","Email"/);
  assert.equal(r.text.split('\n').length, 3);
});

test('favourites need a valid listing id', async () => {
  assert.equal((await call('POST', '/api/favorites', { token: 'tok-buyer', body: { drug_id: 'x' } })).status, 400);
  assert.equal((await call('POST', '/api/favorites', { token: 'tok-buyer', body: { drug_id: ids.drug } })).status, 201);
});

test('unknown routes give JSON 404 and bad JSON gives 400', async () => {
  assert.equal((await call('GET', '/api/nope')).status, 404);
  const res = await fetch(`${base}/api/favorites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-buyer' },
    body: '{bad',
  });
  assert.equal(res.status, 400);
});
