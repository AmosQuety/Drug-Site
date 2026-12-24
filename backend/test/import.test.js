import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSVLine, rowToListing } from '../scripts/import_drugs.js';
import { validateDrugInput } from '../src/validation.js';

test('parses quoted CSV fields', () => {
  assert.deepEqual(parseCSVLine('"A, B","say ""hi""",3'), ['A, B', 'say "hi"', '3']);
});

test('turns a row into a valid listing', () => {
  const row = rowToListing(parseCSVLine('"Brand","Generic","Capsule","250mg","Maker","B1","UGX 12,000","2028-01-31"'));
  const r = validateDrugInput(row, { now: new Date('2026-12-24T00:00:00Z') });
  assert.equal(r.ok, true);
  assert.equal(r.value.price, 12000);
});

test('an expired row is skipped', () => {
  const row = rowToListing(parseCSVLine('"Brand","Generic","Capsule","250mg","","","","2024-10-31"'));
  assert.equal(validateDrugInput(row, { now: new Date('2026-12-24T00:00:00Z') }).ok, false);
});
