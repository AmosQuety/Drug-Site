import { test } from 'vitest';
import assert from 'node:assert/strict';
import { toInternationalDigits, whatsappLink, telLink, expiryStatus, updatedAgo, formatPrice, formatDate } from './format.js';

test('Ugandan phone numbers become international', () => {
  assert.equal(toInternationalDigits('0710 101 000'), '256710101000');
  assert.equal(toInternationalDigits('+256 710-101-000'), '256710101000');
  assert.equal(toInternationalDigits('710101000'), '256710101000');
  assert.equal(toInternationalDigits('00256710101000'), '256710101000');
  assert.equal(toInternationalDigits('Contact Supplier'), null);
  assert.equal(whatsappLink('0710101000'), 'https://wa.me/256710101000');
  assert.equal(telLink('0710101000'), 'tel:+256710101000');
  assert.equal(whatsappLink(''), null);
});

test('expiry status uses Kampala dates', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  assert.equal(expiryStatus('2026-12-23', now), 'expired');
  assert.equal(expiryStatus('2026-12-24', now), 'soon');
  assert.equal(expiryStatus('2027-03-20', now), 'soon');
  assert.equal(expiryStatus('2027-06-30', now), 'ok');
  assert.equal(expiryStatus(null, now), 'unknown');
  assert.equal(expiryStatus('N/A', now), 'unknown');
});

test('updated ago reads naturally', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  assert.equal(updatedAgo('2026-12-24T08:00:00Z', now), 'today');
  assert.equal(updatedAgo('2026-12-23T08:00:00Z', now), 'yesterday');
  assert.equal(updatedAgo('2026-12-14T08:00:00Z', now), '10 days ago');
  assert.equal(updatedAgo('2026-09-01T08:00:00Z', now), '3 months ago');
  assert.equal(updatedAgo(null, now), null);
});

test('prices and dates', () => {
  assert.equal(formatPrice(12000), 'UGX 12,000');
  assert.equal(formatPrice(null), null);
  assert.equal(formatDate('2027-06-30'), '30 Jun 2027');
});
