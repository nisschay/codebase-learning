import test from 'node:test';
import assert from 'node:assert/strict';
import { fixIds, speakable, displayVisual, knownRespellings, words } from '../src/text.mjs';

test('fixIds capitalises id and ids as whole words only', () => {
  assert.equal(fixIds('the id and the ids'), 'the ID and the IDs');
  assert.equal(fixIds('idle ideas, valid'), 'idle ideas, valid');
});

test('speakable applies storyboard respellings longest first, then the seed lexicon', () => {
  const pronounce = [{ word: 'Celery', say: 'sell-er-ee' }, { word: "Celery's", say: 'sell-er-eez' }];
  assert.equal(speakable("Celery's queue sends JSON to Celery", pronounce), 'sell-er-eez queue sends jay-son to sell-er-ee');
  assert.equal(speakable('the user id'), 'the user ID');
  assert.equal(speakable('Onboarding ends once onboarded; SMS autofill fills it'), 'on-boarding ends once on-boarded; SMS auto-fill fills it');
});

test('speakable treats respelling words literally, not as regex', () => {
  assert.equal(speakable('use C++ here, not C', [{ word: 'C++', say: 'see plus plus' }]), 'use see plus plus here, not C');
  assert.equal(speakable('on .NET today', [{ word: '.NET', say: 'dot net' }]), 'on dot net today');
  assert.equal(speakable('a.b and axb', [{ word: 'a.b', say: 'A dot B' }]), 'A dot B and axb');
});

test('displayVisual fixes prose, leaves code alone and drops wrapping backticks', () => {
  const v = displayVisual({ kind: 'steps', chip: '`chat_id`', items: [{ label: 'Find the id', note: 'get(chat_id)' }], lines: ['`x = 1`'] });
  assert.equal(v.chip, 'chat_id');
  assert.equal(v.items[0].label, 'Find the ID');
  assert.equal(v.items[0].note, 'get(chat_id)');
  assert.deepEqual(v.lines, ['x = 1']);
  assert.equal('prompt' in v, false, 'absent keys stay absent');
});

test('knownRespellings includes the word and each part of its respelling', () => {
  const s = knownRespellings([{ word: "Hukum's", say: 'hoo-kum' }]);
  assert.ok(s.has('hukum') && s.has('hoo') && s.has('kum'));
});

test('words counts whitespace-separated words', () => {
  assert.equal(words('  one two\tthree\n'), 3);
});
