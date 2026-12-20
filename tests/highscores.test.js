'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const HS = require('../highscores.js');
const { MAX_ENTRIES, NAME_MAX_LEN, DEFAULT_NAME, STORAGE_KEY } = HS.CONFIG;

function memStorage(initial) {
  const m = new Map(initial ? Object.entries(initial) : []);
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}
const entry = (score, name = 'P', date = '2026-12-20') => ({ name, score, place: 1, date });
const fullList = () => Array.from({ length: MAX_ENTRIES }, (_, i) => entry((i + 1) * 100, 'P' + i));

test('sanitizeName trims, collapses spaces and caps length', () => {
  assert.equal(HS.sanitizeName('  Capy   the  Great  '), 'Capy the Gre');
  assert.equal(HS.sanitizeName('x'.repeat(50)).length, NAME_MAX_LEN);
});
test('sanitizeName falls back to default for empty/invalid input', () => {
  for (const v of ['', '   ', '\u0000\u200b', null, undefined, 42, {}]) assert.equal(HS.sanitizeName(v), DEFAULT_NAME);
});
test('sanitizeName strips control and bidi characters', () => {
  assert.equal(HS.sanitizeName('Ann\u202Ee\n\t'), 'Anne');
});
test('sanitizeName does not split emoji', () => {
  const s = HS.sanitizeName('🦄'.repeat(20));
  assert.equal(Array.from(s).length, NAME_MAX_LEN);
  assert.ok(Array.from(s).every(c => c === '🦄'));
});
test('sanitizeName keeps HTML as plain text (rendered via textContent)', () => {
  assert.equal(HS.sanitizeName('<b>hi</b>'), '<b>hi</b>');
});

test('qualifies: zero/negative/invalid scores never qualify', () => {
  for (const s of [0, -5, NaN, Infinity, '100', null]) assert.equal(HS.qualifies([], s), false);
});
test('qualifies: any positive score qualifies when list has room', () => {
  assert.equal(HS.qualifies([], 1), true);
});
test('qualifies: full list needs to beat lowest score', () => {
  const l = fullList(); // lowest is 100
  assert.equal(HS.qualifies(l, 100), false);
  assert.equal(HS.qualifies(l, 101), true);
});

test('insert keeps order, caps at MAX_ENTRIES and returns rank', () => {
  const r = HS.insert(fullList(), entry(550, 'New'));
  assert.equal(r.list.length, MAX_ENTRIES);
  assert.equal(r.list[r.rank].name, 'New');
  assert.equal(r.rank, 5); // 1000..600 above it
  assert.ok(r.list.every((e, i, a) => i === 0 || a[i - 1].score >= e.score));
  assert.equal(r.list.at(-1).score, 200); // 100 dropped off
});
test('insert: tie goes below the existing equal score', () => {
  const r = HS.insert([entry(300, 'Old')], entry(300, 'New'));
  assert.deepEqual(r.list.map(e => e.name), ['Old', 'New']);
  assert.equal(r.rank, 1);
});
test('insert: non-qualifying score returns rank -1 and unchanged list', () => {
  const r = HS.insert(fullList(), entry(50));
  assert.equal(r.rank, -1);
  assert.equal(r.list.length, MAX_ENTRIES);
});

test('add persists to storage and load reads it back', () => {
  const st = memStorage();
  HS.add(st, entry(120, 'A')); HS.add(st, entry(300, 'B'));
  assert.deepEqual(HS.load(st).map(e => e.name), ['B', 'A']);
  assert.ok(st._m.has(STORAGE_KEY));
});
test('load survives corrupt or tampered storage', () => {
  assert.deepEqual(HS.load(memStorage({ [STORAGE_KEY]: '{not json' })), []);
  assert.deepEqual(HS.load(memStorage({ [STORAGE_KEY]: '"string"' })), []);
  const tampered = JSON.stringify([null, 5, { score: 'x' }, { score: -1 }, { name: '<img src=x>', score: 50.7, place: 9 }]);
  const l = HS.load(memStorage({ [STORAGE_KEY]: tampered }));
  assert.equal(l.length, 1);
  assert.deepEqual(l[0], { name: '<img src=x>', score: 50, place: null, date: '', time: null });
});
test('load/add tolerate missing or throwing storage', () => {
  assert.deepEqual(HS.load(null), []);
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(HS.load(throwing), []);
  assert.equal(HS.save(throwing, [entry(10)]), false);
  assert.equal(HS.add(throwing, entry(10)).rank, 0); // still ranks in-memory, no crash
});

// ---- difficulty levels + race time ----
test('difficulty: four levels, unknown ids fall back to medium', () => {
  assert.deepEqual(HS.DIFFICULTIES.map(d => d.id), ['low', 'medium', 'hard', 'extra']);
  assert.equal(HS.difficulty('nope').id, 'medium');
  assert.equal(HS.difficulty(undefined).id, 'medium');
  const speeds = HS.DIFFICULTIES.map(d => d.rivalSpeed);
  assert.deepEqual([...speeds].sort((a, b) => a - b), speeds, 'rivals get faster with each level');
});
test('difficulty: medium keeps the original storage key (old scores stay)', () => {
  assert.equal(HS.storageKey('medium'), STORAGE_KEY);
  assert.equal(HS.storageKey(), STORAGE_KEY);
  const old = memStorage({ [STORAGE_KEY]: JSON.stringify([entry(500, 'Old')]) });
  assert.equal(HS.load(old, 'medium')[0].name, 'Old');
});
test('difficulty: each level has its own list', () => {
  const st = memStorage();
  HS.add(st, entry(300, 'Lo'), 'low');
  HS.add(st, entry(900, 'Ex'), 'extra');
  assert.deepEqual(HS.load(st, 'low').map(e => e.name), ['Lo']);
  assert.deepEqual(HS.load(st, 'extra').map(e => e.name), ['Ex']);
  assert.deepEqual(HS.load(st, 'hard'), []);
  assert.deepEqual(HS.load(st, 'medium'), []);
});
test('time: saved with one decimal; invalid times become null', () => {
  const st = memStorage();
  HS.add(st, { ...entry(100), time: 61.234 }, 'hard');
  assert.equal(HS.load(st, 'hard')[0].time, 61.2);
  for (const t of [undefined, -3, 0, NaN, Infinity, '50']) assert.equal(HS.normalize([{ ...entry(10), time: t }])[0].time, null);
});
test('formatTime: seconds under a minute, m:ss.s above, dash when missing', () => {
  assert.equal(HS.formatTime(42.5), '42.5s');
  assert.equal(HS.formatTime(61.2), '1:01.2');
  assert.equal(HS.formatTime(null), '–');
});
test('place: 1-5 kept (5 racers in 2-player mode), anything else dropped', () => {
  for (const pl of [1, 4, 5]) assert.equal(HS.normalize([{ ...entry(10), place: pl }])[0].place, pl);
  for (const pl of [0, 6, 2.5, '1']) assert.equal(HS.normalize([{ ...entry(10), place: pl }])[0].place, null);
});
