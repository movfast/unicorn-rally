// High score list: pure logic + browser storage. No DOM code here.
// Works as a plain <script> (exposes window.HighScores) and as a Node module (for tests).
(function (root) {
  'use strict';

  const CONFIG = {
    STORAGE_KEY: 'unicornRallyHighScores',
    MAX_ENTRIES: 10,
    NAME_MAX_LEN: 12,
    DEFAULT_NAME: 'Anonymous',
  };

  // Difficulty levels: only the rivals' speed changes (multiplier on their base speed).
  // Each level keeps its own high score list. Medium uses the original storage key,
  // so scores saved before difficulty levels existed (same rival speed) stay on it.
  const DIFFICULTIES = [
    { id: 'low', label: 'Low', rivalSpeed: 0.88 },
    { id: 'medium', label: 'Medium', rivalSpeed: 1.0 },
    { id: 'hard', label: 'Hard', rivalSpeed: 1.1 },
    { id: 'extra', label: 'Extra hard', rivalSpeed: 1.2 },
  ];
  const DEFAULT_DIFFICULTY = 'medium';
  function difficulty(id) {
    return DIFFICULTIES.find(d => d.id === id) || DIFFICULTIES.find(d => d.id === DEFAULT_DIFFICULTY);
  }
  function storageKey(id) {
    const d = difficulty(id);
    return d.id === DEFAULT_DIFFICULTY ? CONFIG.STORAGE_KEY : CONFIG.STORAGE_KEY + '_' + d.id;
  }

  // Race time in seconds, one decimal; null if missing or nonsense.
  function cleanTime(t) {
    return typeof t === 'number' && Number.isFinite(t) && t > 0 && t < 36000 ? Math.round(t * 10) / 10 : null;
  }
  function formatTime(t) {
    if (t == null) return '–';
    const m = Math.floor(t / 60), sec = t - m * 60;
    return m > 0 ? m + ':' + sec.toFixed(1).padStart(4, '0') : sec.toFixed(1) + 's';
  }

  // Trim, drop control/invisible formatting characters, collapse whitespace, cap length.
  function sanitizeName(raw) {
    let s = typeof raw === 'string' ? raw : '';
    s = s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
    s = Array.from(s).slice(0, CONFIG.NAME_MAX_LEN).join('').trim(); // code points, so emoji aren't split
    return s || CONFIG.DEFAULT_NAME;
  }

  function isValidScore(n) {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0;
  }

  // Keep only well-formed entries; anything else in storage is ignored.
  function normalize(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter(e => e && typeof e === 'object' && isValidScore(e.score))
      .map(e => ({
        name: sanitizeName(e.name),
        score: Math.floor(e.score),
        place: Number.isInteger(e.place) && e.place >= 1 && e.place <= 5 ? e.place : null, // 5 racers in 2-player mode
        date: typeof e.date === 'string' ? e.date.slice(0, 10) : '',
        time: cleanTime(e.time),
      }))
      .sort(compare)
      .slice(0, CONFIG.MAX_ENTRIES);
  }

  // Higher score first; on a tie the older entry stays ahead.
  function compare(a, b) {
    return b.score - a.score || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  }

  function load(storage, diff) {
    try {
      const raw = storage && storage.getItem(storageKey(diff));
      return raw ? normalize(JSON.parse(raw)) : [];
    } catch (e) {
      return []; // corrupt JSON or storage blocked
    }
  }

  function save(storage, list, diff) {
    try {
      storage.setItem(storageKey(diff), JSON.stringify(normalize(list)));
      return true;
    } catch (e) {
      return false; // quota exceeded or storage blocked
    }
  }

  // A score qualifies if it's above zero and the list has room or it beats the lowest entry.
  function qualifies(list, score) {
    if (!isValidScore(score) || score <= 0) return false;
    const l = normalize(list);
    return l.length < CONFIG.MAX_ENTRIES || score > l[l.length - 1].score;
  }

  // Returns { list, rank } where rank is the 0-based position of the new entry (-1 if it didn't make it).
  function insert(list, entry) {
    const l = normalize(list);
    if (!qualifies(l, entry.score)) return { list: l, rank: -1 };
    const e = normalize([entry])[0];
    // Insert after all entries with an equal or higher score (ties: older stays ahead).
    let i = l.findIndex(x => x.score < e.score);
    if (i === -1) i = l.length;
    l.splice(i, 0, e);
    const out = l.slice(0, CONFIG.MAX_ENTRIES);
    return { list: out, rank: i < CONFIG.MAX_ENTRIES ? i : -1 };
  }

  function add(storage, entry, diff) {
    const res = insert(load(storage, diff), entry);
    if (res.rank >= 0) save(storage, res.list, diff);
    return res;
  }

  const api = { CONFIG, DIFFICULTIES, DEFAULT_DIFFICULTY, difficulty, storageKey, formatTime,
    sanitizeName, normalize, load, save, qualifies, insert, add };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HighScores = api;
})(typeof window !== 'undefined' ? window : this);
