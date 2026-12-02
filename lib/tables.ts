import * as cubieMod from "./cubie.ts";
import * as coordsMod from "./coords.ts";

export const N_MOVES = 18;
export const N_P2_MOVES = 10;
export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_SLICE_PERM = 24;
export const N_CORNER_PERM = 40320;
export const N_UD_EDGE_PERM = 40320;
export const N_PARITY = 2;

export const P2_MOVES = new Uint8Array([0, 1, 2, 4, 7, 9, 10, 11, 13, 16]);
export const P2_MOVE_INDEX = new Int8Array([
  0, 1, 2, -1, 3, -1, -1, 4, -1, 5, 6, 7, -1, 8, -1, -1, 9, -1,
]);
export const MOVE_FACE = new Uint8Array([
  0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5,
]);
export const P2_MOVE_FACE = new Uint8Array([0, 0, 0, 1, 2, 3, 3, 3, 4, 5]);
export const INV_MOVE = new Uint8Array([
  2, 1, 0, 5, 4, 3, 8, 7, 6, 11, 10, 9, 14, 13, 12, 17, 16, 15,
]);
export const INV_P2_MOVE = new Uint8Array([2, 1, 0, 3, 4, 7, 6, 5, 8, 9]);
export const PARITY_MOVE = new Uint8Array([
  1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1,
  0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
]);

export function canFollowFace(prevFace: number, nextFace: number): boolean {
  return nextFace !== prevFace && nextFace !== prevFace - 3;
}

export const NEXT_MOVES_P1: Uint8Array[] = Array.from({ length: 19 }, (_, prev) => {
  const pf = prev < 18 ? MOVE_FACE[prev] : 6;
  const list: number[] = [];
  for (let m = 0; m < 18; m++) {
    if (pf === 6 || canFollowFace(pf, MOVE_FACE[m])) list.push(m);
  }
  return new Uint8Array(list);
});

export const NEXT_MOVES_P2: Uint8Array[] = Array.from({ length: 11 }, (_, prev) => {
  const pf = prev < 10 ? P2_MOVE_FACE[prev] : 6;
  const list: number[] = [];
  for (let m = 0; m < 10; m++) {
    if (pf === 6 || canFollowFace(pf, P2_MOVE_FACE[m])) list.push(m);
  }
  return new Uint8Array(list);
});

export const NEXT_MOVES_P2_AFTER_P1: Uint8Array[] = Array.from({ length: 19 }, (_, prev) => {
  const pf = prev < 18 ? MOVE_FACE[prev] : 6;
  const list: number[] = [];
  for (let m = 0; m < 10; m++) {
    if (pf === 6 || P2_MOVE_FACE[m] !== pf) list.push(m);
  }
  return new Uint8Array(list);
});

export interface SolverTables {
  twistMove: Uint16Array;
  flipMove: Uint16Array;
  sliceMove: Uint16Array;
  cornerPermMove: Uint16Array;
  udEdgePermMove: Uint16Array;
  slicePermMove: Uint8Array;
  parityMove: Uint8Array;
  twistSlicePrun: Uint8Array;
  flipSlicePrun: Uint8Array;
  twistFlipPrun: Uint8Array;
  cornerSlicePrun: Uint8Array;
  udEdgeSlicePrun: Uint8Array;
}

interface RawCubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

interface CoordOps<C> {
  makeSolved: () => C;
  applyMove: (cube: C, move: number) => C;
  getTwist: (cube: C) => number;
  setTwist: (cube: C, v: number) => C;
  getFlip: (cube: C) => number;
  setFlip: (cube: C, v: number) => C;
  getSlice: (cube: C) => number;
  setSlice: (cube: C, v: number) => C;
  getCornerPerm: (cube: C) => number;
  setCornerPerm: (cube: C, v: number) => C;
  getUDEdgePerm: (cube: C) => number;
  setUDEdgePerm: (cube: C, v: number) => C;
  getSlicePerm: (cube: C) => number;
  setSlicePerm: (cube: C, v: number) => C;
}

const FACT = new Int32Array([1, 1, 2, 6, 24, 120, 720, 5040, 40320]);
const BINOM: Int32Array[] = Array.from({ length: 13 }, () => new Int32Array(6));
for (let n = 0; n <= 12; n++) {
  BINOM[n][0] = 1;
  for (let k = 1; k <= Math.min(n, 5); k++) {
    BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
  }
}

const BASIC_MOVES: RawCubie[] = [
  {
    cp: new Uint8Array([3, 0, 1, 2, 4, 5, 6, 7]),
    co: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]),
    ep: new Uint8Array([3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    cp: new Uint8Array([4, 1, 2, 0, 7, 5, 6, 3]),
    co: new Uint8Array([2, 0, 0, 1, 1, 0, 0, 2]),
    ep: new Uint8Array([8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0]),
    eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    cp: new Uint8Array([1, 5, 2, 3, 0, 4, 6, 7]),
    co: new Uint8Array([1, 2, 0, 0, 2, 1, 0, 0]),
    ep: new Uint8Array([0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11]),
    eo: new Uint8Array([0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]),
  },
  {
    cp: new Uint8Array([0, 1, 2, 3, 5, 6, 7, 4]),
    co: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0]),
    ep: new Uint8Array([0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11]),
    eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    cp: new Uint8Array([0, 2, 6, 3, 4, 1, 5, 7]),
    co: new Uint8Array([0, 1, 2, 0, 0, 2, 1, 0]),
    ep: new Uint8Array([0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11]),
    eo: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  },
  {
    cp: new Uint8Array([0, 1, 3, 7, 4, 5, 2, 6]),
    co: new Uint8Array([0, 0, 1, 2, 0, 0, 2, 1]),
    ep: new Uint8Array([0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7]),
    eo: new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]),
  },
];

function makeRawSolved(): RawCubie {
  return {
    cp: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}

function mulRaw(a: RawCubie, b: RawCubie): RawCubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const p = b.cp[i];
    cp[i] = a.cp[p];
    const o = a.co[p] + b.co[i];
    co[i] = o >= 3 ? o - 3 : o;
  }
  for (let i = 0; i < 12; i++) {
    const p = b.ep[i];
    ep[i] = a.ep[p];
    eo[i] = a.eo[p] ^ b.eo[i];
  }
  return { cp, co, ep, eo };
}

const RAW_MOVES: RawCubie[] = [];
for (let f = 0; f < 6; f++) {
  const m1 = BASIC_MOVES[f];
  const m2 = mulRaw(m1, m1);
  const m3 = mulRaw(m2, m1);
  RAW_MOVES.push(m1, m2, m3);
}

function permToIndex(arr: Uint8Array, off: number, len: number): number {
  let idx = 0;
  for (let i = 0; i < len - 1; i++) {
    let smaller = 0;
    const v = arr[off + i];
    for (let j = i + 1; j < len; j++) {
      if (arr[off + j] < v) smaller++;
    }
    idx = (idx + smaller) * (len - 1 - i);
  }
  return idx;
}

function indexToPerm(idx: number, arr: Uint8Array, off: number, len: number, base: number): void {
  let used = 0;
  let r = idx;
  for (let i = 0; i < len; i++) {
    const f = FACT[len - 1 - i];
    let q = (r / f) | 0;
    r -= q * f;
    let v = 0;
    while (true) {
      if ((used & (1 << v)) === 0) {
        if (q === 0) break;
        q--;
      }
      v++;
    }
    used |= 1 << v;
    arr[off + i] = base + v;
  }
}

const FALLBACK_OPS: CoordOps<RawCubie> = {
  makeSolved: makeRawSolved,
  applyMove: (c, m) => mulRaw(c, RAW_MOVES[m]),
  getTwist(c) {
    let t = 0;
    for (let i = 0; i < 7; i++) t = t * 3 + c.co[i];
    return t;
  },
  setTwist(c, v) {
    let r = v;
    let sum = 0;
    for (let i = 6; i >= 0; i--) {
      const d = r % 3;
      c.co[i] = d;
      sum += d;
      r = (r / 3) | 0;
    }
    c.co[7] = (3 - (sum % 3)) % 3;
    return c;
  },
  getFlip(c) {
    let f = 0;
    for (let i = 0; i < 11; i++) f = (f << 1) | c.eo[i];
    return f;
  },
  setFlip(c, v) {
    let r = v;
    let par = 0;
    for (let i = 10; i >= 0; i--) {
      const b = r & 1;
      c.eo[i] = b;
      par ^= b;
      r >>>= 1;
    }
    c.eo[11] = par;
    return c;
  },
  getSlice(c) {
    let a = 0;
    let x = 0;
    for (let j = 11; j >= 0; j--) {
      if (c.ep[j] >= 8) {
        a += BINOM[11 - j][x + 1];
        x++;
      }
    }
    return a;
  },
  setSlice(c, v) {
    let r = v;
    let k = 4;
    let s = 8;
    let u = 0;
    for (let j = 0; j < 12; j++) {
      if (k > 0 && r >= BINOM[11 - j][k]) {
        r -= BINOM[11 - j][k];
        c.ep[j] = s++;
        k--;
      } else {
        c.ep[j] = u++;
      }
    }
    return c;
  },
  getCornerPerm: (c) => permToIndex(c.cp, 0, 8),
  setCornerPerm(c, v) {
    indexToPerm(v, c.cp, 0, 8, 0);
    return c;
  },
  getUDEdgePerm: (c) => permToIndex(c.ep, 0, 8),
  setUDEdgePerm(c, v) {
    indexToPerm(v, c.ep, 0, 8, 0);
    return c;
  },
  getSlicePerm: (c) => permToIndex(c.ep, 8, 4),
  setSlicePerm(c, v) {
    indexToPerm(v, c.ep, 8, 4, 8);
    return c;
  },
};

type AnyFn = (...args: unknown[]) => unknown;

function findFn(mod: Record<string, unknown>, pattern: RegExp, exclude?: RegExp): AnyFn | null {
  for (const [k, v] of Object.entries(mod)) {
    if (typeof v === "function" && pattern.test(k) && (!exclude || !exclude.test(k))) {
      return v as AnyFn;
    }
  }
  return null;
}

function tryResolveExternalOps(): CoordOps<unknown> | null {
  try {
    const cm = cubieMod as Record<string, unknown>;
    const xm = coordsMod as Record<string, unknown>;
    const ctor = typeof cm.CubieCube === "function" ? (cm.CubieCube as new () => unknown) : null;
    const factory = findFn(cm, /^(create|make)?(solved|identity)(cubie)?(cube)?$/i);
    const makeSolved = factory ? () => factory() : ctor ? () => new ctor() : null;
    if (!makeSolved) return null;

    const directMove = findFn(cm, /^(apply|do|perform)?move$/i);
    const mulFn = findFn(cm, /^(multiply|mul)(cubie|cube)?s?$/i);
    let moveArr: unknown[] | null = null;
    for (const v of Object.values(cm)) {
      if (Array.isArray(v) && v.length === 18 && v[0] && typeof v[0] === "object") {
        moveArr = v;
        break;
      }
    }
    const applyMove = (cube: unknown, m: number): unknown => {
      if (directMove) {
        const res = directMove(cube, m);
        return res !== undefined ? res : cube;
      }
      if (mulFn && moveArr) {
        const res = mulFn(cube, moveArr[m]);
        return res !== undefined ? res : cube;
      }
      throw new Error("no move fn");
    };

    const bindPair = (
      getRe: RegExp,
      setRe: RegExp,
      size: number,
      moveChanges: number,
      moveFixed: number,
      ex?: RegExp,
    ): [(c: unknown) => number, (c: unknown, v: number) => unknown] | null => {
      const gf = findFn(xm, getRe, ex);
      const sf = findFn(xm, setRe, ex);
      if (!gf || !sf) return null;
      const get = (c: unknown) => Number(gf(c));
      const set = (c: unknown, v: number) => {
        const r = sf(c, v);
        return r !== undefined ? r : c;
      };
      if (get(makeSolved()) !== 0) return null;
      for (const sample of [0, 1, 7, size - 1]) {
        const c = set(makeSolved(), sample);
        if (get(c) !== sample) return null;
      }
      if (get(applyMove(makeSolved(), moveChanges)) === 0) return null;
      if (moveFixed >= 0 && get(applyMove(makeSolved(), moveFixed)) !== 0) return null;
      return [get, set];
    };

    const twist = bindPair(/^get.*twist$/i, /^set.*twist$/i, N_TWIST, 3, 0);
    const flip = bindPair(/^get.*flip$/i, /^set.*flip$/i, N_FLIP, 6, 0);
    const slice = bindPair(/^get.*(ud)?slice$/i, /^set.*(ud)?slice$/i, N_SLICE, 3, 0, /perm|sorted/i);
    const cp = bindPair(/^get.*(corner|c).*perm$/i, /^set.*(corner|c).*perm$/i, N_CORNER_PERM, 0, -1);
    const ep = bindPair(/^get.*(ud.*edge|ude).*perm$/i, /^set.*(ud.*edge|ude).*perm$/i, N_UD_EDGE_PERM, 0, -1);
    const sp = bindPair(/^get.*slice.*perm$/i, /^set.*slice.*perm$/i, N_SLICE_PERM, 4, 0);
    if (!twist || !flip || !slice || !cp || !ep || !sp) return null;

    return {
      makeSolved,
      applyMove,
      getTwist: twist[0],
      setTwist: twist[1],
      getFlip: flip[0],
      setFlip: flip[1],
      getSlice: slice[0],
      setSlice: slice[1],
      getCornerPerm: cp[0],
      setCornerPerm: cp[1],
      getUDEdgePerm: ep[0],
      setUDEdgePerm: ep[1],
      getSlicePerm: sp[0],
      setSlicePerm: sp[1],
    };
  } catch {
    return null;
  }
}

function buildPhase1Move<C>(
  ops: CoordOps<C>,
  size: number,
  get: (c: C) => number,
  set: (c: C, v: number) => C,
): Uint16Array {
  const table = new Uint16Array(size * 18);
  for (let s = 0; s < size; s++) {
    const base = set(ops.makeSolved(), s);
    const row = s * 18;
    for (let f = 0; f < 6; f++) {
      table[row + f * 3] = get(ops.applyMove(base, f * 3));
    }
  }
  for (let s = 0; s < size; s++) {
    const row = s * 18;
    for (let f = 0; f < 6; f++) {
      const q = f * 3;
      const s1 = table[row + q];
      const s2 = table[s1 * 18 + q];
      table[row + q + 1] = s2;
      table[row + q + 2] = table[s2 * 18 + q];
    }
  }
  return table;
}

const P2_GENS = [0, 3, 4, 5, 8, 9];

function buildPhase2Move<C, A extends Uint16Array | Uint8Array>(
  ops: CoordOps<C>,
  table: A,
  size: number,
  get: (c: C) => number,
  set: (c: C, v: number) => C,
): A {
  for (let s = 0; s < size; s++) {
    const base = set(ops.makeSolved(), s);
    const row = s * 10;
    for (let g = 0; g < P2_GENS.length; g++) {
      const pm = P2_GENS[g];
      table[row + pm] = get(ops.applyMove(base, P2_MOVES[pm]));
    }
  }
  for (let s = 0; s < size; s++) {
    const row = s * 10;
    const u1 = table[row];
    const u2 = table[u1 * 10];
    table[row + 1] = u2;
    table[row + 2] = table[u2 * 10];
    const d1 = table[row + 5];
    const d2 = table[d1 * 10 + 5];
    table[row + 6] = d2;
    table[row + 7] = table[d2 * 10 + 5];
  }
  return table;
}

function buildPairPrun(
  moveA: Uint16Array,
  moveB: Uint16Array | Uint8Array,
  sizeA: number,
  sizeB: number,
  nMoves: number,
  queueBuf: Int32Array,
): Uint8Array {
  const total = sizeA * sizeB;
  const dist = new Uint8Array(total);
  dist.fill(0xff);
  dist[0] = 0;
  queueBuf[0] = 0;
  let head = 0;
  let tail = 1;
  const pow2Shift = sizeB === 2048 ? 11 : 0;

  while (head < tail) {
    const idx = queueBuf[head++];
    const nd = dist[idx] + 1;
    const a = pow2Shift ? idx >>> 11 : (idx / sizeB) | 0;
    const b = pow2Shift ? idx & 2047 : idx - a * sizeB;
    const aBase = a * nMoves;
    const bBase = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const na = moveA[aBase + m];
      const nb = moveB[bBase + m];
      const nIdx = pow2Shift ? (na << 11) | nb : na * sizeB + nb;
      if (dist[nIdx] === 0xff) {
        dist[nIdx] = nd;
        queueBuf[tail++] = nIdx;
        if (tail === total) return dist;
      }
    }
  }
  return dist;
}

export function phase1Heuristic(
  t: SolverTables,
  twist: number,
  flip: number,
  slice: number,
): number {
  const h1 = t.twistSlicePrun[twist * N_SLICE + slice];
  const h2 = t.flipSlicePrun[flip * N_SLICE + slice];
  const h3 = t.twistFlipPrun[(twist << 11) | flip];
  const m = h1 > h2 ? h1 : h2;
  return h3 > m ? h3 : m;
}

export function phase2Heuristic(
  t: SolverTables,
  cornerPerm: number,
  udEdgePerm: number,
  slicePerm: number,
): number {
  const h1 = t.cornerSlicePrun[cornerPerm * N_SLICE_PERM + slicePerm];
  const h2 = t.udEdgeSlicePrun[udEdgePerm * N_SLICE_PERM + slicePerm];
  return h1 > h2 ? h1 : h2;
}

let cachedTables: SolverTables | null = null;

export function buildTables(): SolverTables {
  const ops: CoordOps<unknown> = tryResolveExternalOps() ?? (FALLBACK_OPS as CoordOps<unknown>);
  const twistMove = buildPhase1Move(ops, N_TWIST, ops.getTwist, ops.setTwist);
  const flipMove = buildPhase1Move(ops, N_FLIP, ops.getFlip, ops.setFlip);
  const sliceMove = buildPhase1Move(ops, N_SLICE, ops.getSlice, ops.setSlice);
  const cornerPermMove = buildPhase2Move(
    ops,
    new Uint16Array(N_CORNER_PERM * 10),
    N_CORNER_PERM,
    ops.getCornerPerm,
    ops.setCornerPerm,
  );
  const udEdgePermMove = buildPhase2Move(
    ops,
    new Uint16Array(N_UD_EDGE_PERM * 10),
    N_UD_EDGE_PERM,
    ops.getUDEdgePerm,
    ops.setUDEdgePerm,
  );
  const slicePermMove = buildPhase2Move(
    ops,
    new Uint8Array(N_SLICE_PERM * 10),
    N_SLICE_PERM,
    ops.getSlicePerm,
    ops.setSlicePerm,
  );

  const queueBuf = new Int32Array(N_TWIST * N_FLIP);
  const twistSlicePrun = buildPairPrun(twistMove, sliceMove, N_TWIST, N_SLICE, 18, queueBuf);
  const flipSlicePrun = buildPairPrun(flipMove, sliceMove, N_FLIP, N_SLICE, 18, queueBuf);
  const twistFlipPrun = buildPairPrun(twistMove, flipMove, N_TWIST, N_FLIP, 18, queueBuf);
  const cornerSlicePrun = buildPairPrun(
    cornerPermMove,
    slicePermMove,
    N_CORNER_PERM,
    N_SLICE_PERM,
    10,
    queueBuf,
  );
  const udEdgeSlicePrun = buildPairPrun(
    udEdgePermMove,
    slicePermMove,
    N_UD_EDGE_PERM,
    N_SLICE_PERM,
    10,
    queueBuf,
  );

  return {
    twistMove,
    flipMove,
    sliceMove,
    cornerPermMove,
    udEdgePermMove,
    slicePermMove,
    parityMove: PARITY_MOVE,
    twistSlicePrun,
    flipSlicePrun,
    twistFlipPrun,
    cornerSlicePrun,
    udEdgeSlicePrun,
  };
}

export function getTables(): SolverTables {
  if (!cachedTables) cachedTables = buildTables();
  return cachedTables;
}