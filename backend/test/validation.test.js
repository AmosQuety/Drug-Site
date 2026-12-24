import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDrugInput, cleanSearchTerm, csvCell, todayInKampala, pickSupplierProfile } from '../src/validation.js';

const NOW = new Date('2026-12-24T10:00:00Z');
const good = {
  brand_name: ' Panadol ',
  generic_name: 'Paracetamol',
  strength: '500mg',
  dosage_form: 'Tablet',
  expiry_date: '2027-06-30',
  price: '5,000',
};

test('accepts a full listing and cleans it', () => {
  const r = validateDrugInput(good, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.value.brand_name, 'Panadol');
  assert.equal(r.value.price, 5000);
  assert.equal(r.value.availability, 'In stock');
});

test('drops fields a supplier must not set', () => {
  const r = validateDrugInput({ ...good, user_id: 'x', id: 'y', wholesaler_name: 'Fake', hidden: false }, { now: NOW });
  assert.equal(r.ok, true);
  for (const k of ['user_id', 'id', 'wholesaler_name', 'hidden']) assert.equal(k in r.value, false);
});

test('rejects an expiry date in the past', () => {
  const r = validateDrugInput({ ...good, expiry_date: '2026-12-23' }, { now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /already passed/);
});

test('accepts an expiry date of today in Kampala', () => {
  // 22:30 UTC on Dec 24 is already Dec 25 in Kampala.
  const late = new Date('2026-12-24T22:30:00Z');
  assert.equal(todayInKampala(late), '2026-12-25');
  assert.equal(validateDrugInput({ ...good, expiry_date: '2026-12-24' }, { now: late }).ok, false);
  assert.equal(validateDrugInput({ ...good, expiry_date: '2026-12-25' }, { now: late }).ok, true);
});

test('rejects impossible dates, bad prices and bad availability', () => {
  assert.equal(validateDrugInput({ ...good, expiry_date: '2027-02-30' }, { now: NOW }).ok, false);
  assert.equal(validateDrugInput({ ...good, price: -1 }, { now: NOW }).ok, false);
  assert.equal(validateDrugInput({ ...good, price: 'abc' }, { now: NOW }).ok, false);
  assert.equal(validateDrugInput({ ...good, availability: 'Maybe' }, { now: NOW }).ok, false);
});

test('requires the core fields on create', () => {
  const r = validateDrugInput({ brand_name: 'X' }, { now: NOW });
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes('generic_name is required'));
  assert.ok(r.errors.includes('expiry_date is required'));
});

test('partial updates only check what is sent', () => {
  const r = validateDrugInput({ availability: 'Out of stock' }, { partial: true, now: NOW });
  assert.deepEqual(r, { ok: true, value: { availability: 'Out of stock' } });
  assert.equal(validateDrugInput({}, { partial: true, now: NOW }).ok, false);
  assert.equal(validateDrugInput({ brand_name: '' }, { partial: true, now: NOW }).ok, false);
});

test('cleans search terms', () => {
  assert.equal(cleanSearchTerm('  amoxil   250 '), 'amoxil 250');
  assert.equal(cleanSearchTerm(''), null);
  assert.equal(cleanSearchTerm('x'.repeat(101)), null);
  assert.equal(cleanSearchTerm(['a']), null);
});

test('escapes CSV cells and blocks formulas', () => {
  assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell(null), '""');
});

test('picks only known supplier profile fields', () => {
  assert.deepEqual(pickSupplierProfile({ business_name: ' A ', role: 'admin', status: 'approved' }), { business_name: 'A' });
});
