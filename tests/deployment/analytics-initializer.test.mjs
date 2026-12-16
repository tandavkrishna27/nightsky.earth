import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,initialize} from '../../ops/hetzner/initialize-analytics-state.mjs';

test('initializer writes the exact empty aggregate shape',()=>{
  assert.deepEqual(initialState(new Date('2026-12-16T00:00:00Z')),{version:1,trackingSince:'2026-12-16T00:00:00.000Z',updatedAt:'2026-12-16T00:00:00.000Z',toolCalls:0,plans:0,errors:0,tools:{}});
});
test('initializer rejects an untrusted directory before writing',async()=>{
  await assert.rejects(initialize('/does-not-exist/analytics-aggregate.json','/does-not-exist'));
});
