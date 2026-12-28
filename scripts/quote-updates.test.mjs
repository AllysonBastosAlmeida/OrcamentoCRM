import test from 'node:test';
import assert from 'node:assert/strict';
import { replaceUpdatedQuote } from '../src/utils/quoteUpdates.js';

test('saving a remote quote keeps the other remotely loaded quotes visible', () => {
  const first = { id: 'remote-1', poNumber: 1, total: 100 };
  const second = { id: 'remote-2', poNumber: 2, total: 200 };
  const updated = { ...first, title: 'Projeto revisado' };
  const result = replaceUpdatedQuote([first, second], updated);
  assert.deepEqual(result, [updated, second]);
  assert.equal(result[1], second);
  assert.equal(first.title, undefined);
});

test('approval and execution changes match PO even if the locally generated ID differs', () => {
  const original = [{ id: 'remote-generated', poNumber: 215 }, { id: 'other', poNumber: 214 }];
  const updated = { id: 'stored-id', poNumber: '215', approvalStatus: 'Aprovado' };
  assert.deepEqual(replaceUpdatedQuote(original, updated), [updated, original[1]]);
  assert.equal(replaceUpdatedQuote(original, null), original);
});
