import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLabel, key } from '../src/labels.mjs';

test('identity, display and nonmutation', () => {
  const labels = ['Red'];
  assert.equal(key(' RED '), 'red');
  assert.throws(() => addLabel(labels, ' red '), /already exists/);
  assert.deepEqual(addLabel(labels, ' Blue '), ['Red', ' Blue ']);
  assert.deepEqual(labels, ['Red']);
});
test('trimmed length and cap', () => {
  for (const label of [null, '', '   ', 'x'.repeat(25)]) assert.throws(() => addLabel([], label), /length/);
  assert.deepEqual(addLabel([], ` ${'x'.repeat(24)} `), [` ${'x'.repeat(24)} `]);
  assert.throws(() => addLabel(['A', 'B', 'C'], ' a '), /already exists/);
  assert.throws(() => addLabel(['A', 'B', 'C'], 'D'), /at most 3/);
});
