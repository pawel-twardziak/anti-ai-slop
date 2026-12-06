import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseRule, parseCategoryReadme, loadCatalog, RuleFormatError } from '../lib/catalog.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/rules/', import.meta.url));

test('parseRule takes title and text before the first ## section', () => {
  const r = parseRule('# Rule one\n\nDo the first thing.\n\n## Why\n\nBecause.\n', 'alpha/one');
  assert.deepEqual(r, { id: 'alpha/one', category: 'alpha', title: 'Rule one', directive: 'Do the first thing.' });
});

test('parseRule keeps inner blank lines and lists, trims the ends', () => {
  const r = parseRule('# T\n\nA.\nB.\n\n- x\n- y\n\n## Examples\n', 'c/t');
  assert.equal(r.directive, 'A.\nB.\n\n- x\n- y');
});

test('parseRule reads to end of file when there is no ## section', () => {
  assert.equal(parseRule('# T\n\nOnly text.\n', 'c/t').directive, 'Only text.');
});

test('parseRule handles CRLF and a UTF-8 BOM', () => {
  const r = parseRule('﻿# T\r\n\r\nLine 1.\r\nLine 2.\r\n\r\n## Why\r\n', 'c/t');
  assert.equal(r.title, 'T');
  assert.equal(r.directive, 'Line 1.\nLine 2.');
});

test('parseRule rejects a missing title', () => {
  assert.throws(() => parseRule('Text\n', 'c/t'),
    new RuleFormatError('c/t: first non-empty line must be a "# " title'));
});

test('parseRule rejects an empty directive', () => {
  assert.throws(() => parseRule('# T\n\n## Why\n', 'c/t'),
    new RuleFormatError('c/t: missing directive between the title and the first "## " section'));
});

test('parseCategoryReadme returns title and first paragraph; slug when no title', () => {
  assert.deepEqual(parseCategoryReadme('# Alpha rules\r\n\r\nRules used\r\nby tests.\r\n\r\nMore.\r\n', 'alpha'),
    { title: 'Alpha rules', description: 'Rules used by tests.' });
  assert.deepEqual(parseCategoryReadme('No heading.\n', 'beta'), { title: 'beta', description: '' });
});

test('loadCatalog reads fixtures, sorts, falls back to slug, warns on nested dirs', () => {
  const c = loadCatalog(FIXTURES);
  assert.deepEqual(c.categories, [
    { slug: 'alpha', title: 'Alpha rules', description: 'Rules used by the tests.', ruleIds: ['alpha/one', 'alpha/two'] },
    { slug: 'beta', title: 'beta', description: '', ruleIds: ['beta/three'] },
  ]);
  assert.deepEqual([...c.rules.keys()].sort(), ['alpha/one', 'alpha/two', 'beta/three']);
  assert.deepEqual(c.warnings, ['Ignoring nested directory: beta/nested']);
});
