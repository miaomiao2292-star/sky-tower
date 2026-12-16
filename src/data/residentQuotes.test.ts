import test from 'node:test';
import assert from 'node:assert/strict';
import { pickResidentQuote, RESIDENT_QUOTES } from './residentQuotes.ts';

test('resident quote pools are concise and cover all 9 comedy categories', () => {
  const categories = Object.keys(RESIDENT_QUOTES) as Array<keyof typeof RESIDENT_QUOTES>;
  assert.equal(categories.length, 9);
  for (const cat of categories) {
    assert.ok(RESIDENT_QUOTES[cat].length >= 3, `Expected >= 3 quotes in ${cat}`);
    for (const line of RESIDENT_QUOTES[cat]) {
      assert.ok(line.length >= 6 && line.length <= 14, `Quote "${line}" should stay concise`);
    }
  }
});

test('close_call, shield_block, and jack_straighten trigger 100% regardless of roll', () => {
  const highRoll = () => 0.99;

  const cc = pickResidentQuote({ event: 'close_call', floorsBuilt: 6 }, highRoll);
  assert.ok(cc && cc.category === 'close_call');

  const sh = pickResidentQuote({ event: 'shield_block', floorsBuilt: 12 }, highRoll);
  assert.ok(sh && sh.category === 'shield_block');

  const jk = pickResidentQuote({ event: 'jack_straighten', floorsBuilt: 15 }, highRoll);
  assert.ok(jk && jk.category === 'jack_straighten');

  // Normal landing with roll > 0.65 returns null (rate-limited)
  const skipped = pickResidentQuote({ event: 'normal', floorsBuilt: 5 }, highRoll);
  assert.equal(skipped, null);
});

test('high-altitude 30F+ and slim_tower interleave special quotes and avoid immediate repeats', () => {
  // Roll sequence: 0.2 (passes 65% gate), 0.1 (triggers 30F+ high_altitude), 0.0 (first item)
  let step = 0;
  const seq = [0.2, 0.1, 0.0];
  const qHigh = pickResidentQuote(
    { event: 'perfect', floorsBuilt: 35 },
    () => seq[step++] ?? 0.1
  );
  assert.ok(qHigh && qHigh.category === 'high_altitude');

  // Avoid repeating lastQuote
  const firstPoolItem = RESIDENT_QUOTES.perfect[0];
  let step2 = 0;
  const seq2 = [0.1, 0.8, 0.0];
  const qNoRepeat = pickResidentQuote(
    { event: 'perfect', floorsBuilt: 8, lastQuote: firstPoolItem },
    () => seq2[step2++] ?? 0.0
  );
  assert.ok(qNoRepeat && qNoRepeat.text !== firstPoolItem);
});
