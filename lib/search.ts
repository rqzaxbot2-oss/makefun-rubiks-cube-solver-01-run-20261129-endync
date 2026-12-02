export interface SearchOptions {
  maxLen?: number;
  nodeBudget?: number;
  targetLen?: number;
  p2CallBudget?: number;
}

export interface SolveResult {
  moves: string;
  moveList: string[];
  length: number;
  nodes: number;
  axis: number;
  inverse: boolean;
  verified: boolean;
}

interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

const MOVE_NAMES = [
  "U", "U2", "U'", "R", "R2", "R'", "F", "F2", "F'",
  "D", "D2", "D'", "L", "L2", "L'", "B", "B2", "B'",
];
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const P2_FACES = [0, 0, 0, 1, 2, 3, 3, 3, 4, 5];
const ROT_COLOR = [1, 2, 0, 4, 5, 3];
const FACE_BACK = [
  [0, 1, 2, 3, 4, 5],
  [2, 0, 1, 5, 3, 4],
  [1, 2, 0, 4, 5, 3],
];

const CF = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CC = [
  [0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1],
  [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5],
];
const EF = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const EC = [
  [0, 1], [0, 2], [0, 4], [0, 5],
  [3, 1], [3, 2], [3, 4], [3, 5],
  [2, 1], [2, 4], [5, 4], [5, 1],
];

const BINOM: number[][] = Array.from({ length: 13 }, (_, n) =>
  Array.from({ length: 5 }, (_, k) => {
    if (k > n) return 0;
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - i + 1)) / i;
    return r;
  }),
);

let initialized = false;
const FACE_MOVE_PERM: Uint8Array[] = [];
const ROT_PERM = new Uint8Array(54);
const MOVE_CUBIE: Cubie[] = [];
let twistMove: Uint16Array;
let flipMove: Uint16Array;
let sliceMove: Uint16Array;
let cpMove: Uint16Array;
let udEpMove: Uint16Array;
let slicePermMove: Uint8Array;
let sliceTwistPrun: Uint8Array;
let sliceFlipPrun: Uint8Array;
let sliceCpPrun: Uint8Array;
let sliceEpPrun: Uint8Array;

function makeIdCubie(): Cubie {
  const cp = new Uint8Array(8);
  const ep = new Uint8Array(12);
  for (let i = 0; i < 8; i++) cp[i] = i;
  for (let i = 0; i < 12; i++) ep[i] = i;
  return { cp, co: new Uint8Array(8), ep, eo: new Uint8Array(12) };
}

function mulCubie(a: Cubie, b: Cubie, out?: Cubie): Cubie {
  const r = out ?? makeIdCubie();
  for (let i = 0; i < 8; i++) {
    const p = b.cp[i];
    r.cp[i] = a.cp[p];
    r.co[i] = (a.co[p] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const p = b.ep[i];
    r.ep[i] = a.ep[p];
    r.eo[i] = a.eo[p] ^ b.eo[i];
  }
  return r;
}

function invCubie(a: Cubie): Cubie {
  const r = makeIdCubie();
  for (let i = 0; i < 8; i++) {
    const c = a.cp[i];
    r.cp[c] = i;
    r.co[c] = (3 - a.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const e = a.ep[i];
    r.ep[e] = i;
    r.eo[e] = a.eo[i];
  }
  return r;
}

function parseFaceletsToBytes(facelets: string): Uint8Array {
  const s = facelets.trim();
  if (s.length !== 54) throw new Error(`Expected 54 facelets, got ${s.length}`);
  const centers = [s[4], s[13], s[22], s[31], s[40], s[49]];
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const idx = centers.indexOf(s[i]);
    if (idx < 0) throw new Error(`Unknown facelet char '${s[i]}' at ${i}`);
    out[i] = idx;
  }
  return out;
}

function faceletsToCubie(f: Uint8Array): Cubie {
  const r = makeIdCubie();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && f[CF[i][ori]] !== 0 && f[CF[i][ori]] !== 3) ori++;
    if (ori === 3) throw new Error(`Invalid corner orientation at slot ${i}`);
    const c0 = f[CF[i][ori]];
    const c1 = f[CF[i][(ori + 1) % 3]];
    const c2 = f[CF[i][(ori + 2) % 3]];
    let found = -1;
    for (let j = 0; j < 8; j++) {
      if (CC[j][0] === c0 && CC[j][1] === c1 && CC[j][2] === c2) { found = j; break; }
    }
    if (found < 0) throw new Error(`Invalid corner colors at slot ${i}`);
    r.cp[i] = found;
    r.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const c0 = f[EF[i][0]];
    const c1 = f[EF[i][1]];
    let found = -1;
    let eo = 0;
    for (let j = 0; j < 12; j++) {
      if (EC[j][0] === c0 && EC[j][1] === c1) { found = j; eo = 0; break; }
      if (EC[j][0] === c1 && EC[j][1] === c0) { found = j; eo = 1; break; }
    }
    if (found < 0) throw new Error(`Invalid edge colors at slot ${i}`);
    r.ep[i] = found;
    r.eo[i] = eo;
  }
  return r;
}

function buildGeometry(): void {
  const normals = [
    [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
  ];
  const rightV = [
    [1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0],
  ];
  const upV = [
    [0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0],
  ];
  const key = (n: number[], p: number[]): string =>
    `${n[0]},${n[1]},${n[2]}|${p[0]},${p[1]},${p[2]}`;
  const posList: number[][] = [];
  const normList: number[][] = [];
  const lookup = new Map<string, number>();
  for (let i = 0; i < 54; i++) {
    const fi = (i / 9) | 0;
    const u = (i % 3) - 1;
    const v = 1 - (((i % 9) / 3) | 0);
    const n = normals[fi];
    const p = [
      n[0] + u * rightV[fi][0] + v * upV[fi][0],
      n[1] + u * rightV[fi][1] + v * upV[fi][1],
      n[2] + u * rightV[fi][2] + v * upV[fi][2],
    ];
    normList.push(n);
    posList.push(p);
    lookup.set(key(n, p), i);
  }
  for (let i = 0; i < 54; i++) {
    const n = normList[i];
    const p = posList[i];
    ROT_PERM[i] = lookup.get(key([n[1], n[2], n[0]], [p[1], p[2], p[0]]))!;
  }
  const rotCW = (v: number[], ax: number[]): number[] => {
    const d = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2];
    return [
      d * ax[0] + (v[1] * ax[2] - v[2] * ax[1]),
      d * ax[1] + (v[2] * ax[0] - v[0] * ax[2]),
      d * ax[2] + (v[0] * ax[1] - v[1] * ax[0]),
    ];
  };
  for (let fi = 0; fi < 6; fi++) {
    const ax = normals[fi];
    const perm = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      const p = posList[i];
      const d = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2];
      perm[i] = d === 1 ? lookup.get(key(rotCW(normList[i], ax), rotCW(p, ax)))! : i;
    }
    FACE_MOVE_PERM.push(perm);
  }
  const solved = new Uint8Array(54);
  for (let i = 0; i < 54; i++) solved[i] = (i / 9) | 0;
  for (let fi = 0; fi < 6; fi++) {
    const perm = FACE_MOVE_PERM[fi];
    const f1 = new Uint8Array(54);
    for (let i = 0; i < 54; i++) f1[perm[i]] = solved[i];
    const c1 = faceletsToCubie(f1);
    const c2 = mulCubie(c1, c1);
    const c3 = mulCubie(c2, c1);
    MOVE_CUBIE.push(c1, c2, c3);
  }
}

function getTwist(co: Uint8Array): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}

function setTwist(co: Uint8Array, t: number): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}

function getFlip(eo: Uint8Array): number {
  let fl = 0;
  for (let i = 0; i < 11; i++) fl = (fl << 1) | eo[i];
  return fl;
}

function setFlip(eo: Uint8Array, fl: number): void {
  let par = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = fl & 1; par ^= eo[i]; fl >>= 1; }
  eo[11] = par;
}

function getSlice(ep: Uint8Array): number {
  let idx = 0;
  let k = 1;
  for (let p = 0; p < 12; p++) {
    if (ep[11 - p] >= 8) { idx += BINOM[p][k]; k++; }
  }
  return idx;
}

function setSlice(ep: Uint8Array, idx: number): void {
  ep.fill(0);
  let k = 4;
  for (let p = 11; p >= 0 && k > 0; p--) {
    const c = BINOM[p][k];
    if (idx >= c) { idx -= c; ep[11 - p] = 8 + (4 - k); k--; }
  }
}

function permToIdx(arr: Uint8Array, off: number, n: number, sub = 0): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let sm = 0;
    const v = arr[off + i] - sub;
    for (let j = i + 1; j < n; j++) if (arr[off + j] - sub < v) sm++;
    idx = idx * (n - i) + sm;
  }
  return idx;
}

function idxToPerm(idx: number, out: Uint8Array, n: number): void {
  const digits = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const base = n - i;
    digits[i] = idx % base;
    idx = (idx / base) | 0;
  }
  const used = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let cnt = digits[i];
    let v = 0;
    while (used[v] || cnt-- > 0) v++;
    used[v] = 1;
    out[i] = v;
  }
}

function buildPrun(
  nA: number, nB: number, nM: number,
  mA: Uint16Array | Uint8Array, mB: Uint16Array, q: Int32Array,
): Uint8Array {
  const prun = new Uint8Array(nA * nB);
  prun.fill(255);
  prun[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const idx = q[head++];
    const d = prun[idx] + 1;
    const a = (idx / nB) | 0;
    const b = idx - a * nB;
    const ao = a * nM;
    const bo = b * nM;
    for (let m = 0; m < nM; m++) {
      const nIdx = mA[ao + m] * nB + mB[bo + m];
      if (prun[nIdx] === 255) { prun[nIdx] = d; q[tail++] = nIdx; }
    }
  }
  return prun;
}

export function initSolver(): void {
  if (initialized) return;
  initialized = true;
  buildGeometry();
  const tmp = makeIdCubie();
  const out = makeIdCubie();

  twistMove = new Uint16Array(2187 * 18);
  for (let i = 0; i < 2187; i++) {
    setTwist(tmp.co, i);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE_CUBIE[m];
      for (let k = 0; k < 8; k++) out.co[k] = (tmp.co[mv.cp[k]] + mv.co[k]) % 3;
      twistMove[i * 18 + m] = getTwist(out.co);
    }
  }

  flipMove = new Uint16Array(2048 * 18);
  for (let i = 0; i < 2048; i++) {
    setFlip(tmp.eo, i);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE_CUBIE[m];
      for (let k = 0; k < 12; k++) out.eo[k] = tmp.eo[mv.ep[k]] ^ mv.eo[k];
      flipMove[i * 18 + m] = getFlip(out.eo);
    }
  }

  sliceMove = new Uint16Array(495 * 18);
  for (let i = 0; i < 495; i++) {
    setSlice(tmp.ep, i);
    for (let m = 0; m < 18; m++) {
      const mv = MOVE_CUBIE[m];
      for (let k = 0; k < 12; k++) out.ep[k] = tmp.ep[mv.ep[k]];
      sliceMove[i * 18 + m] = getSlice(out.ep);
    }
  }

  const p8 = new Uint8Array(8);
  const q8 = new Uint8Array(8);
  cpMove = new Uint16Array(40320 * 10);
  udEpMove = new Uint16Array(40320 * 10);
  for (let i = 0; i < 40320; i++) {
    idxToPerm(i, p8, 8);
    for (let m = 0; m < 10; m++) {
      const mv = MOVE_CUBIE[P2_MOVES[m]];
      for (let k = 0; k < 8; k++) q8[k] = p8[mv.cp[k]];
      cpMove[i * 10 + m] = permToIdx(q8, 0, 8);
      for (let k = 0; k < 8; k++) q8[k] = p8[mv.ep[k]];
      udEpMove[i * 10 + m] = permToIdx(q8, 0, 8);
    }
  }

  const p4 = new Uint8Array(4);
  const q4 = new Uint8Array(4);
  slicePermMove = new Uint8Array(24 * 10);
  for (let i = 0; i < 24; i++) {
    idxToPerm(i, p4, 4);
    for (let m = 0; m < 10; m++) {
      const mv = MOVE_CUBIE[P2_MOVES[m]];
      for (let k = 0; k < 4; k++) q4[k] = p4[mv.ep[8 + k] - 8];
      slicePermMove[i * 10 + m] = permToIdx(q4, 0, 4);
    }
  }

  const queue = new Int32Array(495 * 2187);
  sliceTwistPrun = buildPrun(495, 2187, 18, sliceMove, twistMove, queue);
  sliceFlipPrun = buildPrun(495, 2048, 18, sliceMove, flipMove, queue);
  sliceCpPrun = buildPrun(24, 40320, 10, slicePermMove, cpMove, queue);
  sliceEpPrun = buildPrun(24, 40320, 10, slicePermMove, udEpMove, queue);
}

function rotateFacelets(f: Uint8Array): Uint8Array {
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[ROT_PERM[i]] = ROT_COLOR[f[i]];
  return out;
}

export function verifySolution(facelets: string, moves: string): boolean {
  initSolver();
  const state = parseFaceletsToBytes(facelets);
  const next = new Uint8Array(54);
  const tokens = moves.trim().length === 0 ? [] : moves.trim().split(/\s+/);
  for (const tok of tokens) {
    const idx = MOVE_NAMES.indexOf(tok);
    if (idx < 0) return false;
    const perm = FACE_MOVE_PERM[(idx / 3) | 0];
    const reps = (idx % 3) + 1;
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < 54; i++) next[perm[i]] = state[i];
      state.set(next);
    }
  }
  for (let f = 0; f < 6; f++) {
    const c = state[f * 9 + 4];
    for (let k = 0; k < 9; k++) if (state[f * 9 + k] !== c) return false;
  }
  return true;
}

export function solveFacelets(facelets: string, options: SearchOptions = {}): SolveResult {
  initSolver();
  const maxLen = options.maxLen ?? 28;
  const nodeBudget = options.nodeBudget ?? 2_500_000;
  const targetLen = options.targetLen ?? 0;
  const p2CallBudget = options.p2CallBudget ?? 60_000;

  const f0 = parseFaceletsToBytes(facelets);
  const f1 = rotateFacelets(f0);
  const f2 = rotateFacelets(f1);
  const rawCubes = [faceletsToCubie(f0), faceletsToCubie(f1), faceletsToCubie(f2)];

  const roots = [0, 1, 2, 3, 4, 5].map((dir) => {
    const axis = dir % 3;
    const inv = dir >= 3;
    const cube = inv ? invCubie(rawCubes[axis]) : rawCubes[axis];
    const twist = getTwist(cube.co);
    const flip = getFlip(cube.eo);
    const slice = getSlice(cube.ep);
    const h1 = Math.max(sliceTwistPrun[slice * 2187 + twist], sliceFlipPrun[slice * 2048 + flip]);
    return { axis, inv, cube, twist, flip, slice, h1 };
  });

  let bestLen = maxLen + 1;
  let bestMoves: number[] = [];
  let bestAxis = 0;
  let bestInv = false;
  let totalNodes = 0;
  const p1Seq = new Int8Array(32);
  const p2Seq = new Int8Array(32);
  const scratchA = makeIdCubie();
  const scratchB = makeIdCubie();

  const recordSolution = (d1: number, d2: number, axis: number, inv: boolean): void => {
    const total = d1 + d2;
    if (total >= bestLen) return;
    const raw: number[] = [];
    for (let i = 0; i < d1; i++) raw.push(p1Seq[i]);
    for (let i = 0; i < d2; i++) raw.push(P2_MOVES[p2Seq[i]]);
    const mapped: number[] = [];
    const fb = FACE_BACK[axis];
    if (inv) {
      for (let i = raw.length - 1; i >= 0; i--) {
        const m = raw[i];
        mapped.push(fb[(m / 3) | 0] * 3 + (2 - (m % 3)));
      }
    } else {
      for (let i = 0; i < raw.length; i++) {
        const m = raw[i];
        mapped.push(fb[(m / 3) | 0] * 3 + (m % 3));
      }
    }
    bestLen = total;
    bestMoves = mapped;
    bestAxis = axis;
    bestInv = inv;
  };

  let p2Nodes = 0;
  let p2Limit = p2CallBudget;

  const dfsP2 = (
    cp: number, ep: number, sp: number, rem: number, depth: number, lastFace: number, isFirst: boolean,
  ): boolean => {
    if (rem === 0) return cp === 0 && ep === 0 && sp === 0;
    if (p2Nodes >= p2Limit) return false;
    p2Nodes++;
    totalNodes++;
    const cpOff = cp * 10;
    const epOff = ep * 10;
    const spOff = sp * 10;
    for (let m = 0; m < 10; m++) {
      const f = P2_FACES[m];
      if (f === lastFace) continue;
      if (!isFirst && f === lastFace - 3) continue;
      const nCp = cpMove[cpOff + m];
      const nEp = udEpMove[epOff + m];
      const nSp = slicePermMove[spOff + m];
      const h = Math.max(sliceCpPrun[nSp * 40320 + nCp], sliceEpPrun[nSp * 40320 + nEp]);
      if (h > rem - 1) continue;
      p2Seq[depth] = m;
      if (dfsP2(nCp, nEp, nSp, rem - 1, depth + 1, f, false)) return true;
      if (p2Nodes >= p2Limit) return false;
    }
    return false;
  };

  const runP2 = (
    rootCube: Cubie, d1: number, p1LastFace: number, axis: number, inv: boolean,
  ): void => {
    const maxP2 = Math.min(bestLen > maxLen ? 18 : 12, bestLen - 1 - d1);
    if (maxP2 < 0) return;
    let cur = rootCube;
    let nxt = scratchA;
    for (let i = 0; i < d1; i++) {
      mulCubie(cur, MOVE_CUBIE[p1Seq[i]], nxt);
      cur = nxt;
      nxt = cur === scratchA ? scratchB : scratchA;
    }
    const cp = permToIdx(cur.cp, 0, 8);
    const ep = permToIdx(cur.ep, 0, 8);
    const sp = permToIdx(cur.ep, 8, 4, 8);
    const h2 = Math.max(sliceCpPrun[sp * 40320 + cp], sliceEpPrun[sp * 40320 + ep]);
    if (h2 > maxP2) return;
    if (h2 === 0) { recordSolution(d1, 0, axis, inv); return; }
    p2Nodes = 0;
    p2Limit = bestLen > maxLen ? 300_000 : p2CallBudget;
    for (let d2 = h2; d2 <= maxP2; d2++) {
      if (d1 + d2 >= bestLen) break;
      if (dfsP2(cp, ep, sp, d2, 0, p1LastFace, true)) {
        recordSolution(d1, d2, axis, inv);
        return;
      }
      if (p2Nodes >= p2Limit) return;
    }
  };

  let passStopNodes = 0;
  let forceSolve = false;

  const dfsP1 = (
    root: typeof roots[number],
    twist: number, flip: number, slice: number,
    rem: number, depth: number, lastFace: number,
  ): void => {
    if (bestLen <= targetLen) return;
    if (!forceSolve && totalNodes >= passStopNodes) return;
    if (rem === 0) {
      if (twist === 0 && flip === 0 && slice === 0) {
        runP2(root.cube, depth, lastFace, root.axis, root.inv);
      }
      return;
    }
    if (depth > 0 && twist === 0 && flip === 0 && slice === 0) return;
    totalNodes++;
    const tOff = twist * 18;
    const fOff = flip * 18;
    const sOff = slice * 18;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (f === lastFace || f === lastFace - 3) continue;
      const nT = twistMove[tOff + m];
      const nF = flipMove[fOff + m];
      const nS = sliceMove[sOff + m];
      const h = Math.max(sliceTwistPrun[nS * 2187 + nT], sliceFlipPrun[nS * 2048 + nF]);
      if (h > rem - 1) continue;
      p1Seq[depth] = m;
      dfsP1(root, nT, nF, nS, rem - 1, depth + 1, f);
      if (bestLen <= targetLen || depth + rem >= bestLen) return;
      if (!forceSolve && totalNodes >= passStopNodes) return;
      if (forceSolve && bestLen <= maxLen) return;
    }
  };

  for (let d1 = 0; d1 < bestLen && d1 <= 14; d1++) {
    if (bestLen <= targetLen || totalNodes >= nodeBudget) break;
    for (let dir = 0; dir < 6; dir++) {
      if (bestLen <= targetLen || d1 >= bestLen || totalNodes >= nodeBudget) break;
      const root = roots[dir];
      if (root.h1 > d1) continue;
      const remBudget = nodeBudget - totalNodes;
      const sliceCap = Math.max(4_000, Math.floor(remBudget / 12));
      passStopNodes = Math.min(nodeBudget, totalNodes + sliceCap);
      dfsP1(root, root.twist, root.flip, root.slice, d1, 0, -1);
    }
  }

  if (bestLen > maxLen) {
    forceSolve = true;
    const root = roots[0];
    for (let d1 = root.h1; d1 <= 12 && bestLen > maxLen; d1++)