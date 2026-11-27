// solve.js — a faster makefun-diff 1.0.0 (v2: typed-array Myers, integer line ids).
// run(input) returns, for { old, new } two strings, exactly the patch string makefun-diff 1.0.0's
// diffPatch returns: same lines, same greedy edit script (the house tie-break: on each diagonal keep
// the path reaching furthest into the old text, the deletion when both reach one point, no edge
// pruning, every run of equal lines followed to the end), same patch format.
//
// v2 over v1: every line gets an integer id from one shared table (the bare last line of a text
// keeps a different id from the same text with its "\n", so ids are compared plain), the search's
// hot loop compares ids instead of line strings, and the state loop is one flat branch tree.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;
/** The "no state" marker for a diagonal; real old positions are >= -1. */
const NONE = -2;

/**
 * The lines of a text, without their "\n": the text cut after every "\n", a last piece with no "\n"
 * kept as a bare line. n is the line count, bare whether the last line has no "\n".
 */
function cut(text) {
  const parts = text.split('\n');
  const bare = parts[parts.length - 1] !== '';
  return { parts, n: bare ? parts.length : parts.length - 1, bare };
}

/**
 * Integer ids of every line, one shared table for both texts: a line's id is its text, and the bare
 * last line of a text takes the id of its text plus a "\n" no real line ever holds. Two lines are
 * equal, "\n" or its absence included, exactly when their ids are equal.
 */
function ids(aF, nA, bareA, bF, nB, bareB) {
  const map = new Map();
  const ida = new Int32Array(nA);
  const la = nA - 1;
  for (let i = 0; i < nA; i++) {
    const p = aF[i];
    const key = i === la && bareA ? p + '\n' : p;
    let id = map.get(key);
    if (id === undefined) { id = map.size; map.set(key, id); }
    ida[i] = id;
  }
  const idb = new Int32Array(nB);
  const lb = nB - 1;
  for (let j = 0; j < nB; j++) {
    const p = bF[j];
    const key = j === lb && bareB ? p + '\n' : p;
    let id = map.get(key);
    if (id === undefined) { id = map.size; map.set(key, id); }
    idb[j] = id;
  }
  return { ida, idb };
}

/**
 * Myers's greedy search of a (old lines) into b (new lines), from their first lines, comparing
 * lines by id. rows[d] holds, for each diagonal k = -d, -d+2, ..., d (index j = (k+d)/2), the
 * furthest old position a path of d edits reaches after it has followed every equal line it can,
 * or NONE. Returns the end: D edits, the end diagonal, and the rows to follow the path back.
 */
function search(a, b, ida, idb, n, m) {
  // The walls: past each text's end the ids never agree (the old wall -1, the new wall -2, so even
  // the two walls never match), and the snake's only test is the id comparison. x never passes n - 1
  // and y never passes m - 1, for a step past a wall needs the wall id, which the other text lacks.
  const ia = new Int32Array(n + 1);
  ia.set(ida);
  ia[n] = -1;
  const ib = new Int32Array(m + 1);
  ib.set(idb);
  ib[m] = -2;
  const rows = [new Int32Array(1)];
  let x = -1, y = -1;
  while (ia[x + 1] === ib[y + 1]) { x++; y++; }
  rows[0][0] = x;
  if (x + 1 >= n && y + 1 >= m) return { D: 0, k: 0, rows };
  const n1 = n - 1, m1 = m - 1;
  for (let d = 1; ; d++) {
    const prev = rows[d - 1];
    const row = new Int32Array(d + 1);
    rows.push(row);
    // j = 0, k = -d: the insertion from the previous row's first diagonal only.
    let k = -d;
    {
      const vIns = prev[0];
      let x;
      if (vIns !== NONE && vIns - k < m) x = vIns;
      else { row[0] = NONE; }
      if (x !== undefined) {
        let y = x - k;
        while (ia[x + 1] === ib[y + 1]) { x++; y++; }
        row[0] = x;
        if (x === n1 && y === m1) return { D: d, k, rows };
      }
    }
    // The interior: both candidates exist.
    for (let j = 1, kk = -d + 2; j < d; j++, kk += 2) {
      const vDel = prev[j - 1];
      const vIns = prev[j];
      let x;
      // The house tie-break: the candidate further into the old text, the deletion at one point.
      if (vDel !== NONE && vDel < n1) {
        x = vDel + 1;
        if (vIns !== NONE && vIns > x && vIns - kk < m) x = vIns;
      } else if (vIns !== NONE && vIns - kk < m) {
        x = vIns;
      } else {
        row[j] = NONE;
        continue;
      }
      let y = x - kk;
      while (ia[x + 1] === ib[y + 1]) { x++; y++; }
      row[j] = x;
      if (x === n1 && y === m1) return { D: d, k: kk, rows };
    }
    // j = d, k = d: the deletion from the previous row's last diagonal only.
    k = d;
    {
      const vDel = prev[d - 1];
      let x;
      if (vDel !== NONE && vDel < n1) x = vDel + 1;
      else { row[d] = NONE; }
      if (x !== undefined) {
        let y = x - k;
        while (ia[x + 1] === ib[y + 1]) { x++; y++; }
        row[d] = x;
        if (x === n1 && y === m1) return { D: d, k, rows };
      }
    }
  }
}

/** run(input) — the answer for one case. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const A = cut(input.old);
  const B = cut(input.new);
  const { parts: aF, n: nA, bare: bareA } = A;
  const { parts: bF, n: nB, bare: bareB } = B;
  const { ida, idb } = ids(aF, nA, bareA, bF, nB, bareB);

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  const limP = nA < nB ? nA : nB;
  while (prefix < limP && ida[prefix] === idb[prefix]) prefix++;
  let suffix = 0;
  const limS = limP - prefix;
  while (suffix < limS && ida[nA - 1 - suffix] === idb[nB - 1 - suffix]) suffix++;

  const a = aF.slice(prefix, nA - suffix);
  const b = bF.slice(prefix, nB - suffix);
  const n = a.length;
  const m = b.length;

  const { D, k: kEnd, rows } = search(a, b, ida.slice(prefix, nA - suffix), idb.slice(prefix, nB - suffix), n, m);

  // The path back from the end: the diagonal and the furthest old position at each d.
  const kpath = new Int32Array(D + 1);
  const vpath = new Int32Array(D + 1);
  for (let d = D, k = kEnd; d >= 0; d--) {
    kpath[d] = k;
    const j = (k + d) >> 1;
    vpath[d] = rows[d][j];
    if (d > 0) {
      const prev = rows[d - 1];
      const vDel = j > 0 ? prev[j - 1] : NONE;
      const vIns = j < d ? prev[j] : NONE;
      k = ((vDel !== NONE && vDel + 1 < n ? vDel + 1 : -2) >= (vIns !== NONE && vIns - k < m ? vIns : -2)) ? k - 1 : k + 1;
    }
  }

  // The change runs, in order, at old line o and new line p (positions in the full texts).
  const changes = [];
  let o = 0, p = 0, deleted = 0, inserted = 0;
  const keep = (c) => { o += c; p += c; };
  const op = (del) => {
    let c = changes.length > 0 ? changes[changes.length - 1] : null;
    if (c === null || c.o + c.dels !== o || c.p + c.ins !== p) { c = { o, p, dels: 0, ins: 0 }; changes.push(c); }
    if (del) { c.dels++; o++; deleted++; } else { c.ins++; p++; inserted++; }
  };
  keep(prefix);
  keep(vpath[0] + 1); // the first run of equal lines
  for (let d = 1; d <= D; d++) {
    const j = (kpath[d] + d) >> 1;
    const prev = rows[d - 1];
    const vDel = j > 0 ? prev[j - 1] : NONE;
    const vIns = j < d ? prev[j] : NONE;
    const del = (vDel !== NONE && vDel + 1 < n ? vDel + 1 : -2) >= (vIns !== NONE && vIns - kpath[d] < m ? vIns : -2);
    op(del);
    keep(vpath[d] - vpath[d - 1] - (del ? 1 : 0)); // the equal lines the step's path followed
  }
  keep(suffix);

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    let h = hunks.length > 0 ? hunks[hunks.length - 1] : null;
    const prev = h !== null ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  // The patch.
  const written = (opch, parts, i, ln, bare) => {
    const s = parts[i];
    return i === ln - 1 && bare ? opch + s + '\n%\n' : opch + s + '\n';
  };
  const out = new Array(1 + 2 * hunks.length);
  let oi = 0;
  out[oi++] = `${FORMAT} old=${nA} new=${nB} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`;
  for (const h of hunks) {
    const first = h[0], last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, nA - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out[oi++] = `@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`;
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out[oi++] = written('=', aF, at, nA, bareA);
      for (let i = 0; i < c.dels; i++) out[oi++] = written('-', aF, c.o + i, nA, bareA);
      for (let i = 0; i < c.ins; i++) out[oi++] = written('+', bF, c.p + i, nB, bareB);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out[oi++] = written('=', aF, at, nA, bareA);
  }
  return out.join('');
}
