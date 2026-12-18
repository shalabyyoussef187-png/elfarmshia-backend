// Smart product-name matching for the storefront search.
//
// Why this exists: the catalog names are Latin ("La Roche-Posay Anthelios ...")
// while customers type Arabic ("لاورش", "لا روش", "لاروش") or misspell a word
// ("anethel"). A plain `name contains "Laroche"` answers 0 for all of those.
//
// This module keeps one small in-memory index of product names per warm function
// instance (id + name + availability only, ~17.5k rows, built in ~450ms, refreshed
// every 10 minutes) and answers a query with ranked ids. The database still owns
// every filter, every count and every displayed field, so price, stock, category
// counts and paging keep working exactly as they do today.
//
// Tiers, in order:
//   1) exact: normalized + compacted text, every typed word required, ranked.
//      A consonant skeleton bridges the two alphabets, so "لاورش" reaches
//      "La Roche-posay" and "sun block" reaches "صن بلوك".
//   2) close: nothing exact, so words match loosely (prefix + edit distance,
//      which absorbs "anethel" -> "anthelios"); flagged approx.
//   3) nothing: at most 5 very close names, flagged approx.
//
// Ported from the storefront's catalogSearch.js (PR #10), kept identical so the
// numbers match the ones measured there.

const prisma = require('./prisma');

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

const norm = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // harakat + tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

const compact = (t) => norm(t).replace(/[^a-z0-9\u0621-\u064A]/g, '');

const ARABIC_RE = /[\u0621-\u064A]/;
const scriptOf = (t) => (ARABIC_RE.test(String(t || '')) ? 'ar' : 'lat');

const AR_TO_SKEL = {
  ا: '', أ: '', إ: '', آ: '', ء: '', ؤ: '', ئ: '', ى: '', ي: '', و: '',
  ب: 'b', ت: 't', ث: 's', ج: 'j', ح: 'h', خ: 'k', د: 'd', ذ: 'z', ر: 'r',
  ز: 'z', س: 's', ش: 'S', ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: '', غ: 'g',
  ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', ة: 'h',
};

const LAT_PAIRS = [
  ['ph', 'f'], ['ch', 'S'], ['sh', 'S'], ['th', 't'],
  ['kh', 'k'], ['gh', 'g'], ['ck', 'k'], ['qu', 'k'], ['x', 'ks'],
];
const LAT_DROP = new Set(['a', 'e', 'i', 'o', 'u', 'y']);
const LAT_TO_SKEL = {
  b: 'b', c: 'k', d: 'd', f: 'f', g: 'g', h: 'h', j: 'j', k: 'k', l: 'l',
  m: 'm', n: 'n', p: 'p', q: 'k', r: 'r', s: 's', t: 't', v: 'f', w: 'w',
  z: 'z',
};

function skeleton(text) {
  let s = compact(text);
  if (!s) return '';
  if (scriptOf(s) === 'ar') {
    let out = '';
    for (const ch of s) out += AR_TO_SKEL[ch] !== undefined ? AR_TO_SKEL[ch] : ch;
    return out;
  }
  for (const [from, to] of LAT_PAIRS) s = s.split(from).join(to);
  let out = '';
  for (const ch of s) {
    if (LAT_DROP.has(ch)) continue;
    out += LAT_TO_SKEL[ch] !== undefined ? LAT_TO_SKEL[ch] : ch;
  }
  return out;
}

const latinPart = (s) => s.replace(/[^a-z]/g, '');
const arabicPart = (s) => s.replace(/[^\u0621-\u064A]/g, '');

// How Arabic speakers write the vitamin letters (spelled-out letter -> letter).
const VITAMIN_LETTERS = { دي: 'd', سي: 'c', اي: 'e', ايه: 'a', كي: 'k', بي: 'b' };

// "فيتامين دي 3" -> the exact vitamin, i.e. "vitamin d3" (whole letter, not any "d").
function vitaminPattern(query) {
  const q = norm(query);
  let m = q.match(/^(?:فيتامين|vitamin)\s+(\S+?)\s*(\d{1,2})?$/);
  let letter = null;
  let num = null;
  if (m) {
    letter = VITAMIN_LETTERS[m[1]] || (/^[a-ek]$/.test(m[1]) ? m[1] : null);
    num = m[2];
  } else if ((m = q.match(/^(دي|سي|اي|ايه|كي|بي)\s*(\d{1,2})$/))) {
    letter = VITAMIN_LETTERS[m[1]];
    num = m[2];
  } else if ((m = q.match(/^([a-ek])\s*(\d{1,2})$/))) {
    letter = m[1];
    num = m[2];
  }
  if (!letter) return null;
  return new RegExp(`vitamin\\s*${letter}${num ? '\\s*' + num : ''}(?![a-z])`);
}

const nameWords = (n) => n.split(/[^a-z0-9\u0600-\u06FF]+/).filter(Boolean);

function buildEntry(p) {
  const name = norm(p.name);
  return {
    id: p.id,
    name: p.name,
    n: name,
    nc: compact(name),
    words: nameWords(name),
    skLat: skeleton(latinPart(name)),
    skAr: skeleton(arabicPart(name)),
    out: p.isAvailable === false || p.quantity === 0,
  };
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev2 = null;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1);
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

const MAX_RESULTS = 400; // hard ceiling on ids handed to the database
const NEAR_MAX = 5;
const SKELETON_MIN = 3;
const LOOSE_FLOOR = 0.45;
const LOOSE_KEEP = 0.9;

function tokenInName(p, t) {
  if (t.length <= 2) return p.words.some((w) => w.startsWith(t));
  return p.nc.includes(t);
}

function rankOf(p, qc, tokens) {
  if (!tokens.every((t) => tokenInName(p, t))) return -1;
  if (p.nc.startsWith(qc)) return 0;
  if (p.words.some((w) => w.startsWith(qc))) return 1;
  if (tokens.every((t) => p.words.some((w) => w.startsWith(t)))) return 2;
  return 3;
}

function pairOverlap(t, w) {
  const total = t.length - 1;
  if (total < 1 || w.length < 2) return 0;
  let hit = 0;
  for (let i = 0; i < total; i++) {
    const a = t[i];
    const b = t[i + 1];
    for (let j = 0; j < w.length - 1; j++) {
      if (w[j] === a && w[j + 1] === b) {
        hit += 1;
        break;
      }
    }
  }
  return hit / total;
}

function similarity(t, w) {
  const max = Math.max(t.length, w.length);
  const d = editDistance(t, w);
  if (d / max > 0.55) return 0;
  let prefix = 0;
  while (prefix < t.length && prefix < w.length && t[prefix] === w[prefix]) prefix++;
  return 0.15 * (prefix / t.length) + 0.5 * (1 - d / max) + 0.35 * pairOverlap(t, w);
}

function looseScore(p, t) {
  if (tokenInName(p, t)) return 1;
  for (const w of p.words) if (t.length >= 3 && w.startsWith(t)) return 0.9;
  if (t.length < 4) return 0;
  let best = 0;
  for (const w of p.words) {
    if (w.length < 3 || w.charCodeAt(0) !== t.charCodeAt(0)) continue;
    if (Math.abs(w.length - t.length) > 3) continue;
    const s = similarity(t, w);
    if (s > best) best = s;
  }
  return best;
}

// "لاروش" for "لاورش": the same word with one pair of letters swapped.
function sameWordUpToSwap(w, q) {
  if (w.length !== q.length) return false;
  let i = 0;
  while (i < w.length && w[i] === q[i]) i += 1;
  if (i === w.length) return true;
  if (i + 1 >= w.length || w[i] !== q[i + 1] || w[i + 1] !== q[i]) return false;
  return w.slice(i + 2) === q.slice(i + 2);
}

const byAvailability = (x, y) => (x.out ? 1 : 0) - (y.out ? 1 : 0) || x.nc.length - y.nc.length;

function nearNames(index, tokens, limit) {
  const scored = [];
  for (const p of index) {
    let total = 0;
    let ok = true;
    for (const t of tokens) {
      if (t.length < 4) {
        ok = false;
        break;
      }
      const max = t.length >= 7 ? 2 : 1;
      let best = Infinity;
      for (const w of p.words) {
        if (w.charCodeAt(0) !== t.charCodeAt(0)) continue;
        best = Math.min(best, editDistance(t, w.slice(0, Math.max(t.length, 4))));
        if (best === 0) break;
      }
      if (best > max) {
        ok = false;
        break;
      }
      total += best;
    }
    if (ok) scored.push({ p, total });
  }
  scored.sort((x, y) => x.total - y.total);
  return scored.slice(0, limit).map((s) => s.p);
}

// Returns { items: [entry], approx, truncated } — items are already ranked.
function searchList(index, query, limit = MAX_RESULTS) {
  const q = norm(query);
  const tokens = q.split(' ').map(compact).filter(Boolean);
  const cap = Math.min(Number.isFinite(limit) ? limit : MAX_RESULTS, MAX_RESULTS);
  if (!tokens.length || cap < 1) return { items: [], approx: false, truncated: false };

  const pat = vitaminPattern(query);
  if (pat) {
    const vit = index.filter((p) => pat.test(p.n));
    if (vit.length) {
      vit.sort((x, y) => (pat.test(y.n) ? 2 : 0) + (y.out ? 0 : 1) - ((pat.test(x.n) ? 2 : 0) + (x.out ? 0 : 1)));
      return { items: vit.slice(0, cap), approx: false, truncated: vit.length > cap };
    }
  }

  const qc = compact(q);
  const queryScript = scriptOf(q);
  const joined = tokens.join('');

  const exact = [];
  const taken = new Set();
  for (const p of index) {
    const rank = rankOf(p, qc, tokens);
    if (rank < 0) continue;
    exact.push({ p, rank });
    taken.add(p.id);
  }

  const qs = skeleton(joined);
  const crossed = [];
  if (qs.length >= SKELETON_MIN) {
    const prefixOk = queryScript === 'ar' || qs.length >= SKELETON_MIN + 1;
    for (const p of index) {
      if (taken.has(p.id)) continue;
      const other = queryScript === 'ar' ? p.skLat : p.skAr;
      if (other && prefixOk && other.startsWith(qs)) {
        crossed.push(p);
      } else if (queryScript === 'ar' && p.words.some((w) => sameWordUpToSwap(w, joined))) {
        crossed.push(p);
      }
    }
    crossed.sort(byAvailability);
  }

  if (exact.length || crossed.length) {
    exact.sort((x, y) => x.rank - y.rank || byAvailability(x.p, y.p));
    const all = [...exact.map((h) => h.p), ...crossed];
    return { items: all.slice(0, cap), approx: false, truncated: all.length > cap };
  }

  const loose = [];
  let bestMean = 0;
  for (const p of index) {
    let total = 0;
    let ok = true;
    for (const t of tokens) {
      const sc = looseScore(p, t);
      if (!sc) {
        ok = false;
        break;
      }
      total += sc;
    }
    if (!ok) continue;
    const mean = total / tokens.length;
    if (mean < LOOSE_FLOOR) continue;
    loose.push({ p, mean });
    if (mean > bestMean) bestMean = mean;
  }
  if (loose.length) {
    const keep = Math.max(LOOSE_FLOOR, bestMean * LOOSE_KEEP);
    loose.sort((x, y) => y.mean - x.mean || byAvailability(x.p, y.p));
    const all = loose.filter((h) => h.mean >= keep);
    const items = all.slice(0, cap).map((h) => h.p);
    if (items.length) return { items, approx: true, truncated: all.length > cap };
  }

  const near = nearNames(index, tokens, Math.min(NEAR_MAX, cap));
  return { items: near, approx: near.length > 0, truncated: false };
}

// ---- the index itself -------------------------------------------------------
// One index per warm instance. Rebuilt every 10 minutes; a delete or a rename
// shows up within that window, and a product removed from the DB is filtered out
// of the result rows by the database query itself (the id no longer exists).
const TTL_MS = 10 * 60 * 1000;
let cache = null;
let inflight = null;

async function buildIndex() {
  const rows = await prisma.product.findMany({
    select: { id: true, name: true, isAvailable: true, quantity: true },
  });
  return rows.map(buildEntry);
}

async function getIndex() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.entries;
  if (!inflight) {
    inflight = buildIndex()
      .then((entries) => {
        cache = { at: Date.now(), entries };
        return entries;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

// Ranked ids for a query, capped. Never throws: a failed index build returns []
// and the caller falls back to the plain database search.
async function matchIds(query, cap = MAX_RESULTS) {
  try {
    const index = await getIndex();
    return searchList(index, query, cap);
  } catch (err) {
    console.error('productSearch index failed:', err && err.message);
    return { items: [], approx: false, truncated: false, failed: true };
  }
}

module.exports = {
  matchIds,
  searchList,
  buildEntry,
  norm,
  compact,
  skeleton,
  MAX_RESULTS,
};
