import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate } from '../src/utils/formatters.js';

test('calendar dates retain their day in the Sao Paulo timezone', t => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  t.after(() => { if (previous == null) delete process.env.TZ; else process.env.TZ = previous; });
  assert.equal(formatDate('2027-01-27'), '27/01/2027');
  assert.equal(formatDate('2026-12-31'), '31/12/2026');
  assert.equal(formatDate('2027-01-27T02:00:00Z'), '26/01/2027');
  assert.equal(formatDate(''), '--');
  assert.equal(formatDate('invalid'), '--');
});
