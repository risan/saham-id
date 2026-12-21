import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeHref } from './i18n.js';

test('comparison links keep the page language and selected stocks', () => {
  const href = '/compare/?items=BBCA,BBRI';

  assert.equal(localizeHref(href, 'en'), '/en/compare/?items=BBCA,BBRI');
  assert.equal(localizeHref(href, 'id'), href);
  assert.equal(localizeHref('/download/idx.zip', 'en'), '/download/idx.zip');
});
