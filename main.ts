import * as fs from "node:fs";
import * as path from "node:path";

interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

interface Probe {
  k: number;
  inv: number;
  cubie: Cubie;
  twist: number;
  flip: number;
  slice: number;
  nodes: number;
}

interface Tables {
  moveCubes: Cubie[];
  twistMove: Uint16Array;
  flipMove: Uint16Array;
  sliceMove: Uint16Array;
  cpMove: Uint16Array;
  udEpMove: Uint16Array;
  spMove: Uint8Array;
  sliceTwistPrun: Int8Array;
  sliceFlipPrun: Int8Array;
  twistFlipPrun: Int8Array;
  cpSpPrun: Int8Array;
  udEpSpPrun: Int8Array;
}

const FACE_ORDER = "URFDLB";
const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const SUFFIX = ["", "2", "'"];
const FACE_MAP = [1, 2, 0, 4, 5, 3];
const INV_FACE_MAP = [2, 0, 1, 5, 3, 4];
const ALL_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const G1_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const G1_FACE = [0, 0, 0, 1, 2, 3, 3, 3, 4, 5];
const NON_G1_MOVES = [3, 5, 6, 8, 12, 14, 15, 17];

const FACE_CYCLES: number[][][] = [
  [[0, 2, 8, 6], [1, 5, 7, 3], [45, 9, 18, 36], [46, 10, 19, 37], [47, 11, 20, 38]],
  [[9, 11, 17, 15], [10, 14, 16, 12], [20, 2, 51, 29], [23, 5, 48, 32], [26, 8, 45, 35]],
  [[18, 20, 26, 24], [19, 23, 25, 21], [6, 9, 29, 44], [7, 12, 28, 41], [8, 15, 27, 38]],
  [[27, 29, 35, 33], [28, 32, 34, 30], [24, 15, 51, 42], [25, 16, 52, 43], [26, 17, 53, 44]],
  [[36, 38, 44, 42], [37, 41, 43, 39], [0, 18, 27, 53], [3, 21, 30, 50], [6, 24, 33, 47]],
  [[45, 47, 53, 51], [46, 50, 52, 48], [2, 36, 33, 17], [1, 39, 34, 14], [0, 42, 35, 11]],
];

const CORNER_F: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];

const EDGE_F: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];

const C: Int32Array[] = Array.from({ length: 12 }, () => new Int32Array(5));
for (let n = 0; n < 12; n++) {
  C[n][0] = 1;
  for (let k = 1; k < 5 && k <= n; k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
}

function buildRotIdx(): Uint8Array {
  const basis: number[][][] = [
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
    [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  ];
  const map = new Map<string, number>();
  const pts: number[][] = [];
  for (let f = 0; f < 6; f++) {
    const [nv, rv, dv] = basis[f];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const idx = f * 9 + r * 3 + c;
        const p = [
          nv[0] + (c - 1) * rv[0] + (r - 1) * dv[0],
          nv[1] + (c - 1) * rv[1] + (r - 1) * dv[1],
          nv[2] + (c - 1) * rv[2] + (r - 1) * dv[2],
          nv[0], nv[1], nv[2],
        ];
        pts[idx] = p;
        map.set(p.join(","), idx);
      }
    }
  }
  const rot = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const p = pts[i];
    rot[i] = map.get([p[1], p[2], p[0], p[4], p[5], p[3]].join(","))!;
  }
  return rot;
}

const ROT_IDX = buildRotIdx();

function rotateFacelets(f: string): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[ROT_IDX[i]] = FACE_ORDER[FACE_MAP[FACE_ORDER.indexOf(f[i])]];
  return out.join("");
}

function applyMoves(facelets: string, moves: readonly number[]): string {
  const s = facelets.split("");
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const cycles = FACE_CYCLES[(m / 3) | 0];
    const turns = (m % 3) + 1;
    for (let t = 0; t < turns; t++) {
      for (let c = 0; c < 5; c++) {
        const cy = cycles[c];
        const tmp = s[cy[3]];
        s[cy[3]] = s[cy[2]];
        s[cy[2]] = s[cy[1]];
        s[cy[1]] = s[cy[0]];
        s[cy[0]] = tmp;
      }
    }
  }
  return s.join("");
}

function isSolved(facelets: string): boolean {
  if (facelets.length !== 54) return false;
  for (let f = 0; f < 6; f++) {
    const center = facelets[f * 9 + 4];
    for (let i = 0; i < 9; i++) if (facelets[f * 9 + i] !== center) return false;
  }
  return true;
}

function normalizeCenters(facelets: string): string {
  const centers = [facelets[4], facelets[13], facelets[22], facelets[31], facelets[40], facelets[49]];
  let same = true;
  for (let f = 0; f < 6; f++) if (centers[f] !== FACE_ORDER[f]) same = false;
  if (same) return facelets;
  let out = "";
  for (let i = 0; i < 54; i++) {
    const idx = centers.indexOf(facelets[i]);
    out += idx >= 0 ? FACE_ORDER[idx] : facelets[i];
  }
  return out;
}

function makeCubie(): Cubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) cp[i] = i;
  for (let i = 0; i < 12; i++) ep[i] = i;
  return { cp, co, ep, eo };
}

function fromFacelets(facelets: string): Cubie {
  const f = new Uint8Array(54);
  for (let i = 0; i < 54; i++) f[i] = FACE_ORDER.indexOf(facelets[i]);
  const c = makeCubie();
  for (let i = 0; i < 8; i++) {
    const cf = CORNER_F[i];
    let ori = 0;
    for (; ori < 3; ori++) if (f[cf[ori]] === 0 || f[cf[ori]] === 3) break;
    const c0 = f[cf[ori]];
    const c1 = f[cf[(ori + 1) % 3]];
    const c2 = f[cf[(ori + 2) % 3]];
    for (let j = 0; j < 8; j++) {
      const t = CORNER_F[j];
      if (((t[0] / 9) | 0) === c0 && ((t[1] / 9) | 0) === c1 && ((t[2] / 9) | 0) === c2) {
        c.cp[i] = j;
        c.co[i] = ori;
        break;
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    const ef = EDGE_F[i];
    const c0 = f[ef[0]];
    const c1 = f[ef[1]];
    for (let j = 0; j < 12; j++) {
      const t = EDGE_F[j];
      const t0 = (t[0] / 9) | 0;
      const t1 = (t[1] / 9) | 0;
      if (c0 === t0 && c1 === t1) { c.ep[i] = j; c.eo[i] = 0; break; }
      if (c0 === t1 && c1 === t0) { c.ep[i] = j; c.eo[i] = 1; break; }
    }
  }
  return c;
}

function invCubie(a: Cubie): Cubie {
  const out = makeCubie();
  for (let i = 0; i < 8; i++) {
    out.cp[a.cp[i]] = i;
    out.co[a.cp[i]] = (3 - a.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    out.ep[a.ep[i]] = i;
    out.eo[a.ep[i]] = a.eo[i];
  }
  return out;
}

function getTwist(co: Uint8Array): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}

function setTwist(co: Uint8Array, t: number): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { const v = t % 3; co[i] = v; sum += v; t = (t - v) / 3; }
  co[7] = (3 - (sum % 3)) % 3;
}

function getFlip(eo: Uint8Array): number {
  let fl = 0;
  for (let i = 0; i < 11; i++) fl = (fl << 1) | eo[i];
  return fl;
}

function setFlip(eo: Uint8Array, fl: number): void {
  let par = 0;
  for (let i = 10; i >= 0; i--) { const v = fl & 1; eo[i] = v; par ^= v; fl >>= 1; }
  eo[11] = par;
}

function getSlice(ep: Uint8Array): number {
  let rank = 0;
  let r = 4;
  for (let i = 11; i >= 0 && r > 0; i--) {
    if (ep[i] >= 8) r--;
    else rank += C[i][r - 1];
  }
  return rank;
}

function setSlice(ep: Uint8Array, rank: number): void {
  let r = 4;
  let ns = 0;
  let sl = 8;
  for (let i = 11; i >= 0; i--) {
    if (r > 0 && rank >= C[i][r - 1]) { rank -= C[i][r - 1]; ep[i] = ns++; }
    else if (r > 0) { ep[i] = sl++; r--; }
    else ep[i] = ns++;
  }
}

function permToIdx(arr: Uint8Array, off: number, n: number): number {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    const v = arr[off + i];
    for (let j = i + 1; j < n; j++) if (arr[off + j] < v) smaller++;
    idx = idx * (n - i) + smaller;
  }
  return idx;
}

function idxToPerm(idx: number, arr: Uint8Array, off: number, n: number, base: number): void {
  const d = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const rad = n - i;
    d[i] = idx % rad;
    idx = (idx - d[i]) / rad;
  }
  const used = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let k = d[i];
    for (let v = 0; v < n; v++) {
      if (!used[v]) {
        if (k === 0) { arr[off + i] = base + v; used[v] = 1; break; }
        k--;
      }
    }
  }
}

function buildPrun(
  nA: number,
  nB: number,
  moveA: Uint16Array | Uint8Array,
  moveB: Uint16Array | Uint8Array,
  numMoves: number
): Int8Array {
  const size = nA * nB;
  const prun = new Int8Array(size);
  prun.fill(-1);
  const q = new Int32Array(size);
  prun[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = prun[s] + 1;
    const a = (s / nB) | 0;
    const b = s - a * nB;
    const aOff = a * numMoves;
    const bOff = b * numMoves;
    for (let m = 0; m < numMoves; m++) {
      const ns = moveA[aOff + m] * nB + moveB[bOff + m];
      if (prun[ns] === -1) { prun[ns] = d; q[tail++] = ns; }
    }
  }
  return prun;
}

function buildTables(): Tables {
  const moveCubes: Cubie[] = [];
  for (let m = 0; m < 18; m++) moveCubes.push(fromFacelets(applyMoves(SOLVED, [m])));
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove = new Uint16Array(40320 * 10);
  const udEpMove = new Uint16Array(40320 * 10);
  const spMove = new Uint8Array(24 * 10);
  const a8 = new Uint8Array(8);
  const b8 = new Uint8Array(8);
  const a12 = new Uint8Array(12);
  const b12 = new Uint8Array(12);

  for (let i = 0; i < 2187; i++) {
    setTwist(a8, i);
    for (let m = 0; m < 18; m++) {
      const mc = moveCubes[m];
      for (let k = 0; k < 8; k++) b8[k] = (a8[mc.cp[k]] + mc.co[k]) % 3;
      twistMove[i * 18 + m] = getTwist(b8);
    }
  }
  for (let i = 0; i < 2048; i++) {
    setFlip(a12, i);
    for (let m = 0; m < 18; m++) {
      const mc = moveCubes[m];
      for (let k = 0; k < 12; k++) b12[k] = (a12[mc.ep[k]] + mc.eo[k]) & 1;
      flipMove[i * 18 + m] = getFlip(b12);
    }
  }
  for (let i = 0; i < 495; i++) {
    setSlice(a12, i);
    for (let m = 0; m < 18; m++) {
      const mc = moveCubes[m];
      for (let k = 0; k < 12; k++) b12[k] = a12[mc.ep[k]];
      sliceMove[i * 18 + m] = getSlice(b12);
    }
  }
  for (let i = 0; i < 40320; i++) {
    idxToPerm(i, a8, 0, 8, 0);
    for (let gm = 0; gm < 10; gm++) {
      const mc = moveCubes[G1_MOVES[gm]];
      for (let k = 0; k < 8; k++) b8[k] = a8[mc.cp[k]];
      cpMove[i * 10 + gm] = permToIdx(b8, 0, 8);
      for (let k = 0; k < 8; k++) b8[k] = a8[mc.ep[k]];
      udEpMove[i * 10 + gm] = permToIdx(b8, 0, 8);
    }
  }
  for (let i = 0; i < 24; i++) {
    idxToPerm(i, a12, 8, 4, 8);
    for (let gm = 0; gm < 10; gm++) {
      const mc = moveCubes[G1_MOVES[gm]];
      for (let k = 8; k < 12; k++) b12[k] = a12[mc.ep[k]];
      spMove[i * 10 + gm] = permToIdx(b12, 8, 4);
    }
  }
  return {
    moveCubes, twistMove, flipMove, sliceMove, cpMove, udEpMove, spMove,
    sliceTwistPrun: buildPrun(495, 2187, sliceMove, twistMove, 18),
    sliceFlipPrun: buildPrun(495, 2048, sliceMove, flipMove, 18),
    twistFlipPrun: buildPrun(2187, 2048, twistMove, flipMove, 18),
    cpSpPrun: buildPrun(40320, 24, cpMove, spMove, 10),
    udEpSpPrun: buildPrun(40320, 24, udEpMove, spMove, 10),
  };
}

function unmapMoves(p1: Int32Array, d1: number, p2: Int32Array, d2: number, k: number, inv: number): number[] {
  const len = d1 + d2;
  const seq = new Array<number>(len);
  for (let i = 0; i < d1; i++) seq[i] = p1[i];
  for (let i = 0; i < d2; i++) seq[d1 + i] = p2[i];
  if (inv === 1) {
    seq.reverse();
    for (let i = 0; i < len; i++) {
      const m = seq[i];
      seq[i] = ((m / 3) | 0) * 3 + (2 - (m % 3));
    }
  }
  if (k > 0) {
    const fmap = k === 1 ? INV_FACE_MAP : FACE_MAP;
    for (let i = 0; i < len; i++) {
      const m = seq[i];
      seq[i] = fmap[(m / 3) | 0] * 3 + (m % 3);
    }
  }
  return seq;
}

function solveCube(rawFacelets: string, tab: Tables, totalBudget: number): string {
  const norm = normalizeCenters(rawFacelets);
  if (isSolved(norm)) return "";
  const f0 = norm;
  const f1 = rotateFacelets(f0);
  const f2 = rotateFacelets(f1);
  const faces = [f0, f1, f2];
  const probes: Probe[] = [];
  for (let k = 0; k < 3; k++) {
    const cf = fromFacelets(faces[k]);
    const ci = invCubie(cf);
    for (let inv = 0; inv < 2; inv++) {
      const cu = inv === 0 ? cf : ci;
      probes.push({ k, inv, cubie: cu, twist: getTwist(cu.co), flip: getFlip(cu.eo), slice: getSlice(cu.ep), nodes: 0 });
    }
  }

  const { moveCubes, twistMove, flipMove, sliceMove, cpMove, udEpMove, spMove } = tab;
  const { sliceTwistPrun, sliceFlipPrun, twistFlipPrun, cpSpPrun, udEpSpPrun } = tab;
  const p1Moves = new Int32Array(32);
  const p2Moves = new Int32Array(32);
  const cpA = new Uint8Array(8);
  const cpB = new Uint8Array(8);
  const epA = new Uint8Array(12);
  const epB = new Uint8Array(12);
  let bestLen = 25;
  let bestMoves: number[] | null = null;
  let probeCap = Math.max(200_000, Math.floor(totalBudget / 6));
  let curD1 = 0;
  let curD2 = 0;

  function dfs2(probe: Probe, cp: number, ud: number, sp: number, rem: number, lastFace: number, first: boolean): boolean {
    if (rem === 0) return cp === 0 && ud === 0 && sp === 0;
    probe.nodes++;
    if (bestMoves !== null && probe.nodes >= probeCap) return false;
    const cpOff = cp * 10;
    const udOff = ud * 10;
    const spOff = sp * 10;
    for (let gm = 0; gm < 10; gm++) {
      const face = G1_FACE[gm];
      if (face === lastFace) continue;
      if (!first && lastFace >= 3 && face === lastFace - 3) continue;
      const ncp = cpMove[cpOff + gm];
      const nsp = spMove[spOff + gm];
      if (cpSpPrun[ncp * 24 + nsp] >= rem) continue;
      const nud = udEpMove[udOff + gm];
      if (udEpSpPrun[nud * 24 + nsp] >= rem) continue;
      p2Moves[curD2 - rem] = G1_MOVES[gm];
      if (dfs2(probe, ncp, nud, nsp, rem - 1, face, false)) return true;
      if (bestMoves !== null && probe.nodes >= probeCap) return false;
    }
    return false;
  }

  function tryPhase2(probe: Probe, lastFace: number): void {
    let curCp = cpA;
    let nxtCp = cpB;
    let curEp = epA;
    let nxtEp = epB;
    curCp.set(probe.cubie.cp);
    curEp.set(probe.cubie.ep);
    for (let s = 0; s < curD1; s++) {
      const mc = moveCubes[p1Moves[s]];
      for (let i = 0; i < 8; i++) nxtCp[i] = curCp[mc.cp[i]];
      for (let i = 0; i < 12; i++) nxtEp[i] = curEp[mc.ep[i]];
      let t = curCp; curCp = nxtCp; nxtCp = t;
      t = curEp; curEp = nxtEp; nxtEp = t;
    }
    const cp = permToIdx(curCp, 0, 8);
    const ud = permToIdx(curEp, 0, 8);
    const sp = permToIdx(curEp, 8, 4);
    const p2Min = Math.max(cpSpPrun[cp * 24 + sp], udEpSpPrun[ud * 24 + sp]);
    const maxD2 = bestLen - 1 - curD1;
    if (p2Min > maxD2) return;
    for (let d2 = p2Min; d2 <= maxD2; d2++) {
      curD2 = d2;
      if (dfs2(probe, cp, ud, sp, d2, curD1 > 0 ? lastFace : -1, true)) {
        const cand = unmapMoves(p1Moves, curD1, p2Moves, d2, probe.k, probe.inv);
        if (isSolved(applyMoves(norm, cand))) {
          bestMoves = cand;
          bestLen = cand.length;
        }
        return;
      }
      if (bestMoves !== null && probe.nodes >= probeCap) return;
    }
  }

  function dfs1(probe: Probe, t: number, f: number, s: number, rem: number, lastFace: number, depth: number): void {
    if ((bestMoves !== null && probe.nodes >= probeCap) || curD1 >= bestLen) return;
    if (rem === 0) { tryPhase2(probe, lastFace); return; }
    probe.nodes++;
    const t18 = t * 18;
    const f18 = f * 18;
    const s18 = s * 18;
    const moves = rem === 1 ? NON_G1_MOVES : ALL_MOVES;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const face = (m / 3) | 0;
      if (face === lastFace || (lastFace >= 3 && face === lastFace - 3)) continue;
      const nt = twistMove[t18 + m];
      const ns = sliceMove[s18 + m];
      if (sliceTwistPrun[ns * 2187 + nt] >= rem) continue;
      const nf = flipMove[f18 + m];
      if (sliceFlipPrun[ns * 2048 + nf] >= rem) continue;
      if (twistFlipPrun[nt * 2048 + nf] >= rem) continue;
      p1Moves[depth] = m;
      dfs1(probe, nt, nf, ns, rem - 1, face, depth + 1);
      if ((bestMoves !== null && probe.nodes >= probeCap) || curD1 >= bestLen) return;
    }
  }

  for (let d1 = 0; d1 < bestLen; d1++) {
    curD1 = d1;
    let anyActive = false;
    for (let p = 0; p < 6; p++) {
      const pr = probes[p];
      if (bestMoves !== null && pr.nodes >= probeCap) continue;
      anyActive = true;
      const h = Math.max(
        sliceTwistPrun[pr.slice * 2187 + pr.twist],
        sliceFlipPrun[pr.slice * 2048 + pr.flip],
        twistFlipPrun[pr.twist * 2048 + pr.flip]
      );
      if (h > d1) continue;
      dfs1(pr, pr.twist, pr.flip, pr.slice, d1, -1, 0);
      if (d1 >= bestLen) break;
    }
    if (bestMoves === null && d1 >= 12) probeCap *= 2;
    if (bestMoves !== null && !anyActive) break;
  }

  const sol = bestMoves ?? [];
  return sol.map((m) => FACE_ORDER[(m / 3) | 0] + SUFFIX[m % 3]).join(" ");
}

function findFiles(dir: string, targetName: string): string[] {
  const out: string[] = [];
  function walk(cur: string): void {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && (targetName === "" ? e.name.endsWith(".txt") : e.name === targetName)) out.push(full);
    }
  }
  walk(dir);
  return out;
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || process.argv[3] || (fs.existsSync("/output") ? "/output" : "./output");
  fs.mkdirSync(outDir, { recursive: true });
  const inCand = process.env.MAKEFUN_INPUT_DIR || process.env.INPUT_DIR || process.argv[2] || (fs.existsSync("/input") ? "/input" : "");
  const tab = buildTables();

  if (inCand && fs.existsSync(inCand)) {
    const stat = fs.statSync(inCand);
    if (stat.isFile()) {
      const raw = fs.readFileSync(inCand, "utf8").replace(/\s+/g, "");
      fs.writeFileSync(path.join(outDir, "solution.txt"), solveCube(raw, tab, 6_000_000) + "\n");
      return;
    }
    const cubeFiles = findFiles(inCand, "cube.txt");
    if (cubeFiles.length > 0) {
      const budget = Math.max(1_200_000, Math.min(6_000_000, Math.floor(48_000_000 / cubeFiles.length)));
      for (const cf of cubeFiles) {
        const raw = fs.readFileSync(cf, "utf8").replace(/\s+/g, "");
        const relDir = path.relative(inCand, path.dirname(cf));
        const destDir = relDir ? path.join(outDir, relDir) : outDir;
        fs.mkdirSync(destDir, { recursive: true });
        fs.writeFileSync(path.join(destDir, "solution.txt"), solveCube(raw, tab, budget) + "\n");
      }
      return;
    }
    const txtFiles = findFiles(inCand, "");
    if (txtFiles.length > 0) {
      const budget = Math.max(1_200_000, Math.min(6_000_000, Math.floor(48_000_000 / txtFiles.length)));
      for (const tf of txtFiles) {
        const lines = fs.readFileSync(tf, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length === 54);
        if (lines.length === 0) continue;
        const rel = path.relative(inCand, tf);
        const dest = path.join(outDir, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const sols = lines.map((l) => solveCube(l, tab, Math.floor(budget / lines.length)));
        fs.writeFileSync(dest, sols.join("\n") + "\n");
      }
      return;
    }
  }

  const demo = applyMoves(SOLVED, [3, 1, 8, 12, 10, 15, 5, 0, 7, 11, 13, 17, 2, 4, 6, 9]);
  fs.writeFileSync(path.join(outDir, "solution.txt"), solveCube(demo, tab, 1_200_000) + "\n");
}

main();