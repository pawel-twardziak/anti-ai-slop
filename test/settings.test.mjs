import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SettingsFormatError, parseSettings, setOutputStyle, effectiveOutputStyle } from '../lib/settings.mjs';

test('setOutputStyle adds, replaces and deletes only outputStyle', () => {
  const src = '{\n    "model": "x",\n    "outputStyle": "Concise",\n    "env": {}\n}\n';
  assert.equal(setOutputStyle(src, 'Anti-slop'), '{\n    "model": "x",\n    "outputStyle": "Anti-slop",\n    "env": {}\n}\n');
  assert.equal(setOutputStyle(src, null), '{\n    "model": "x",\n    "env": {}\n}\n');
  assert.equal(setOutputStyle(null, 'Anti-slop'), '{\n  "outputStyle": "Anti-slop"\n}\n');
  assert.equal(setOutputStyle('{"a":1}', 'S'), '{\n  "a": 1,\n  "outputStyle": "S"\n}\n');
});
test('BOM and CRLF survive a rewrite', () => {
  const out = setOutputStyle('\uFEFF{\r\n  "a": 1\r\n}\r\n', 'S');
  assert.equal(out, '\uFEFF{\r\n  "a": 1,\r\n  "outputStyle": "S"\r\n}\r\n');
  assert.deepEqual(parseSettings('\uFEFF{"a":1}'), { a: 1 });
});
test('tab indentation is kept', () => {
  assert.equal(setOutputStyle('{\n\t"a": 1\n}\n', 'S'), '{\n\t"a": 1,\n\t"outputStyle": "S"\n}\n');
});
test('non-object settings are invalid', () => {
  for (const bad of ['[]', 'null', '"x"', '{', '']) assert.throws(() => parseSettings(bad), SettingsFormatError);
  assert.throws(() => setOutputStyle('[]', 'S'), SettingsFormatError);
  assert.deepEqual(parseSettings(null), {});
});
test('effectiveOutputStyle takes the first layer that sets it', () => {
  assert.deepEqual(effectiveOutputStyle([{ data: {} }, { data: { outputStyle: 'A' } }, { data: { outputStyle: 'B' } }]), { value: 'A', index: 1 });
  assert.equal(effectiveOutputStyle([{ data: null }, { data: { outputStyle: 3 } }]), null);
});
