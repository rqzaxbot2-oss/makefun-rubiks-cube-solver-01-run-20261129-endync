export const FACE_NAMES = ["U", "R", "F", "D", "L", "B"] as const;

export const MOVE_NAMES = [
  "U", "U2", "U'",
  "R", "R2", "R'",
  "F", "F2", "F'",
  "D", "D2", "D'",
  "L", "L2", "L'",
  "B", "B2", "B'",
] as const;

export const MOVE_COUNT = 18;

export const CENTER_FACELET = [4, 13, 22, 31, 40, 49] as const;

export const CORNER_FACELET: readonly (readonly [number, number, number])[] = [
  [8, 9, 20],   // URF
  [6, 18, 38],  // UFL
  [0, 36, 47],  // ULB
  [2, 45, 11],  // UBR
  [29, 26, 15], // DFR
  [27, 44, 24], // DLF
  [33, 53, 42], // DBL
  [35, 17, 51], // DRB
];

export const CORNER_COLOR: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], // URF
  [0, 2, 4], // UFL
  [0, 4, 5], // ULB
  [0, 5, 1], // UBR
  [3, 2, 1], // DFR
  [3, 4, 2], // DLF
  [3, 5, 4], // DBL
  [3, 1, 5], // DRB
];

export const EDGE_FACELET: readonly (readonly [number, number])[] = [
  [5, 10],  // UR
  [7, 19],  // UF
  [3, 37],  // UL
  [1, 46],  // UB
  [32, 16], // DR
  [28, 25], // DF
  [30, 43], // DL
  [34, 52], // DB
  [23, 12], // FR
  [21, 41], // FL
  [50, 39], // BL
  [48, 14], // BR
];

export const EDGE_COLOR: readonly (readonly [number, number])[] = [
  [0, 1], // UR
  [0, 2], // UF
  [0, 4], // UL
  [0, 5], // UB
  [3, 1], // DR
  [3, 2], // DF
  [3, 4], // DL
  [3, 5], // DB
  [2, 1], // FR
  [2, 4], // FL
  [5, 4], // BL
  [5, 1], // BR
];

export const MOVE_INV = new Uint8Array([
  2, 1, 0,
  5, 4, 3,
  8, 7, 6,
  11, 10, 9,
  14, 13, 12,
  17, 16, 15,
]);

// Maps a face in conjugated axis frame a back to the original frame (S^-a * m * S^a).
export const AXIS_FACE_MAP: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5], // axis 0 (U-D)
  [1, 2, 0, 4, 5, 3], // axis 1 (R-L): U->R, R->F, F->U, D->L, L->B, B->D
  [2, 0, 1, 5, 3, 4], // axis 2 (F-B): U->F, R->U, F->R, D->B, L->D, B->L
];

export const AXIS_MOVE_MAP: readonly Uint8Array[] = AXIS_FACE_MAP.map((faceMap) => {
  const map = new Uint8Array(MOVE_COUNT);
  for (let m = 0; m < MOVE_COUNT; m++) {
    const face = (m / 3) | 0;
    const pow = m % 3;
    map[m] = faceMap[face] * 3 + pow;
  }
  return map;
});

const MOVE_NAME_TO_INDEX = new Map<string, number>();
for (let i = 0; i < MOVE_NAMES.length; i++) {
  MOVE_NAME_TO_INDEX.set(MOVE_NAMES[i], i);
}

export class CubieCube {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;

  constructor(
    cp?: ArrayLike<number>,
    co?: ArrayLike<number>,
    ep?: ArrayLike<number>,
    eo?: ArrayLike<number>,
  ) {
    this.cp = cp ? Uint8Array.from(cp) : new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = co ? Uint8Array.from(co) : new Uint8Array(8);
    this.ep = ep ? Uint8Array.from(ep) : new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = eo ? Uint8Array.from(eo) : new Uint8Array(12);
  }

  clone(): CubieCube {
    return new CubieCube(this.cp, this.co, this.ep, this.eo);
  }

  copyFrom(other: CubieCube): void {
    this.cp.set(other.cp);
    this.co.set(other.co);
    this.ep.set(other.ep);
    this.eo.set(other.eo);
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) {
      if (this.cp[i] !== i || this.co[i] !== 0) return false;
    }
    for (let i = 0; i < 12; i++) {
      if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    }
    return true;
  }

  equals(other: CubieCube): boolean {
    for (let i = 0; i < 8; i++) {
      if (this.cp[i] !== other.cp[i] || this.co[i] !== other.co[i]) return false;
    }
    for (let i = 0; i < 12; i++) {
      if (this.ep[i] !== other.ep[i] || this.eo[i] !== other.eo[i]) return false;
    }
    return true;
  }

  multiplyCornersInto(b: CubieCube, out: CubieCube): void {
    const acp = this.cp;
    const aco = this.co;
    const bcp = b.cp;
    const bco = b.co;
    const ocp = out.cp;
    const oco = out.co;
    for (let i = 0; i < 8; i++) {
      const j = bcp[i];
      ocp[i] = acp[j];
      const o = aco[j] + bco[i];
      oco[i] = o >= 3 ? o - 3 : o;
    }
  }

  multiplyEdgesInto(b: CubieCube, out: CubieCube): void {
    const aep = this.ep;
    const aeo = this.eo;
    const bep = b.ep;
    const beo = b.eo;
    const oep = out.ep;
    const oeo = out.eo;
    for (let i = 0; i < 12; i++) {
      const j = bep[i];
      oep[i] = aep[j];
      oeo[i] = aeo[j] ^ beo[i];
    }
  }

  multiplyInto(b: CubieCube, out: CubieCube): void {
    this.multiplyCornersInto(b, out);
    this.multiplyEdgesInto(b, out);
  }

  multiply(b: CubieCube): CubieCube {
    const out = new CubieCube();
    this.multiplyInto(b, out);
    return out;
  }

  multiplySym(b: CubieCube): CubieCube {
    const out = new CubieCube();
    for (let i = 0; i < 8; i++) {
      const j = b.cp[i];
      out.cp[i] = this.cp[j];
      const a = this.co[j];
      const bo = b.co[i];
      const aRef = a >= 3;
      const bRef = bo >= 3;
      const aOri = aRef ? a - 3 : a;
      const bOri = bRef ? bo - 3 : bo;
      const ori = bRef ? (bOri - aOri + 3) % 3 : (aOri + bOri) % 3;
      out.co[i] = aRef !== bRef ? ori + 3 : ori;
    }
    this.multiplyEdgesInto(b, out);
    return out;
  }

  inverseInto(out: CubieCube): void {
    for (let i = 0; i < 8; i++) {
      const c = this.cp[i];
      out.cp[c] = i;
      const o = this.co[i];
      out.co[c] = o === 0 ? 0 : 3 - o;
    }
    for (let i = 0; i < 12; i++) {
      const e = this.ep[i];
      out.ep[e] = i;
      out.eo[e] = this.eo[i];
    }
  }

  inverse(): CubieCube {
    const out = new CubieCube();
    this.inverseInto(out);
    return out;
  }

  applyMove(move: number): CubieCube {
    return this.multiply(MOVES[move]);
  }

  applyMoves(moves: readonly number[]): CubieCube {
    let cur = this.clone();
    let tmp = new CubieCube();
    for (let i = 0; i < moves.length; i++) {
      cur.multiplyInto(MOVES[moves[i]], tmp);
      const swap = cur;
      cur = tmp;
      tmp = swap;
    }
    return cur;
  }

  toFacelets(): string {
    const f = new Array<string>(54);
    for (let i = 0; i < 6; i++) {
      f[CENTER_FACELET[i]] = FACE_NAMES[i];
    }
    for (let i = 0; i < 8; i++) {
      const c = this.cp[i];
      const o = this.co[i];
      const cf = CORNER_FACELET[i];
      const cc = CORNER_COLOR[c];
      for (let k = 0; k < 3; k++) {
        f[cf[(k + o) % 3]] = FACE_NAMES[cc[k]];
      }
    }
    for (let i = 0; i < 12; i++) {
      const e = this.ep[i];
      const o = this.eo[i];
      const ef = EDGE_FACELET[i];
      const ec = EDGE_COLOR[e];
      f[ef[o]] = FACE_NAMES[ec[0]];
      f[ef[o ^ 1]] = FACE_NAMES[ec[1]];
    }
    return f.join("");
  }

  verify(): number {
    const cornerSeen = new Uint8Array(8);
    let coSum = 0;
    for (let i = 0; i < 8; i++) {
      const c = this.cp[i];
      const o = this.co[i];
      if (c > 7 || cornerSeen[c] || o > 2) return -1;
      cornerSeen[c] = 1;
      coSum += o;
    }
    if (coSum % 3 !== 0) return -2;

    const edgeSeen = new Uint8Array(12);
    let eoSum = 0;
    for (let i = 0; i < 12; i++) {
      const e = this.ep[i];
      const o = this.eo[i];
      if (e > 11 || edgeSeen[e] || o > 1) return -3;
      edgeSeen[e] = 1;
      eoSum += o;
    }
    if ((eoSum & 1) !== 0) return -4;

    if (parityOf(this.cp) !== parityOf(this.ep)) return -5;
    return 0;
  }
}

export function parityOf(perm: Uint8Array): number {
  let s = 0;
  for (let i = perm.length - 1; i > 0; i--) {
    for (let j = i - 1; j >= 0; j--) {
      if (perm[j] > perm[i]) s ^= 1;
    }
  }
  return s;
}

export const BASIC_MOVES: readonly CubieCube[] = [
  // U
  new CubieCube(
    [3, 0, 1, 2, 4, 5, 6, 7],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ),
  // R
  new CubieCube(
    [4, 1, 2, 0, 7, 5, 6, 3],
    [2, 0, 0, 1, 1, 0, 0, 2],
    [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ),
  // F
  new CubieCube(
    [1, 5, 2, 3, 0, 4, 6, 7],
    [1, 2, 0, 0, 2, 1, 0, 0],
    [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
    [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  ),
  // D
  new CubieCube(
    [0, 1, 2, 3, 5, 6, 7, 4],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ),
  // L
  new CubieCube(
    [0, 2, 6, 3, 4, 1, 5, 7],
    [0, 1, 2, 0, 0, 2, 1, 0],
    [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ),
  // B
  new CubieCube(
    [0, 1, 3, 7, 4, 5, 2, 6],
    [0, 0, 1, 2, 0, 0, 2, 1],
    [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  ),
];

export const MOVES: readonly CubieCube[] = (() => {
  const list: CubieCube[] = [];
  for (let f = 0; f < 6; f++) {
    const m1 = BASIC_MOVES[f];
    const m2 = m1.multiply(m1);
    const m3 = m2.multiply(m1);
    list.push(m1, m2, m3);
  }
  return list;
})();

// 120-degree rotation around the URF-DBL axis: U->R->F->U, D->L->B->D.
export const SYM_URF3 = new CubieCube(
  [0, 4, 5, 1, 3, 7, 6, 2],
  [1, 2, 1, 2, 2, 1, 2, 1],
  [1, 8, 5, 9, 3, 11, 7, 10, 0, 4, 6, 2],
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1],
);

export const SYM_URF3_INV = SYM_URF3.multiply(SYM_URF3);

// 180-degree rotation around F-B axis: U<->D, R<->L.
export const SYM_F2 = new CubieCube(
  [5, 4, 7, 6, 1, 0, 3, 2],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [6, 5, 4, 7, 2, 1, 0, 3, 9, 8, 11, 10],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
);

// 90-degree clockwise rotation around U-D axis: B->R->F->L->B.
export const SYM_U4 = new CubieCube(
  [3, 0, 1, 2, 7, 4, 5, 6],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [3, 0, 1, 2, 7, 4, 5, 6, 11, 8, 9, 10],
  [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1],
);

// Mirror reflection across RL plane: R<->L. Corner orientations carry +3 mirror flag.
export const SYM_LR2 = new CubieCube(
  [1, 0, 3, 2, 5, 4, 7, 6],
  [3, 3, 3, 3, 3, 3, 3, 3],
  [2, 1, 0, 3, 6, 5, 4, 7, 9, 8, 11, 10],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
);

export function fromFacelets(facelets: string): CubieCube {
  const s = facelets.trim();
  if (s.length !== 54) {
    throw new Error(`Expected 54 facelets, got ${s.length}`);
  }
  const colorMap = new Map<string, number>();
  for (let i = 0; i < 6; i++) {
    const ch = s[CENTER_FACELET[i]];
    if (colorMap.has(ch)) {
      throw new Error(`Duplicate center color '${ch}'`);
    }
    colorMap.set(ch, i);
  }
  const colors = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const col = colorMap.get(s[i]);
    if (col === undefined) {
      throw new Error(`Unknown facelet color '${s[i]}' at index ${i}`);
    }
    colors[i] = col;
  }

  const cube = new CubieCube();
  for (let i = 0; i < 8; i++) {
    const cf = CORNER_FACELET[i];
    let ori = -1;
    for (let k = 0; k < 3; k++) {
      const col = colors[cf[k]];
      if (col === 0 || col === 3) {
        ori = k;
        break;
      }
    }
    if (ori === -1) {
      throw new Error(`Corner ${i} missing U/D sticker`);
    }
    const c0 = colors[cf[ori]];
    const c1 = colors[cf[(ori + 1) % 3]];
    const c2 = colors[cf[(ori + 2) % 3]];
    let matched = -1;
    for (let j = 0; j < 8; j++) {
      const cc = CORNER_COLOR[j];
      if (cc[0] === c0 && cc[1] === c1 && cc[2] === c2) {
        matched = j;
        break;
      }
    }
    if (matched === -1) {
      throw new Error(`Invalid corner colors at slot ${i}`);
    }
    cube.cp[i] = matched;
    cube.co[i] = ori;
  }

  for (let i = 0; i < 12; i++) {
    const ef = EDGE_FACELET[i];
    const c0 = colors[ef[0]];
    const c1 = colors[ef[1]];
    let matched = -1;
    let eo = 0;
    for (let j = 0; j < 12; j++) {
      const ec = EDGE_COLOR[j];
      if (ec[0] === c0 && ec[1] === c1) {
        matched = j;
        eo = 0;
        break;
      }
      if (ec[0] === c1 && ec[1] === c0) {
        matched = j;
        eo = 1;
        break;
      }
    }
    if (matched === -1) {
      throw new Error(`Invalid edge colors at slot ${i}`);
    }
    cube.ep[i] = matched;
    cube.eo[i] = eo;
  }

  const err = cube.verify();
  if (err !== 0) {
    throw new Error(`Invalid cube state (code ${err})`);
  }
  return cube;
}

// Conjugates cube into axis frame a (0: U-D, 1: R-L, 2: F-B) via S^a * cube * S^-a.
export function conjugateAxis(cube: CubieCube, axis: number): CubieCube {
  if (axis === 0) return cube.clone();
  if (axis === 1) return SYM_URF3.multiply(cube).multiply(SYM_URF3_INV);
  if (axis === 2) return SYM_URF3_INV.multiply(cube).multiply(SYM_URF3);
  throw new Error(`Invalid axis ${axis}`);
}

export function unmapMove(move: number, axis: number): number {
  return AXIS_MOVE_MAP[axis][move];
}

export function invertMoves(moves: readonly number[]): number[] {
  const n = moves.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = MOVE_INV[moves[n - 1 - i]];
  }
  return out;
}

export function formatMoves(moves: readonly number[]): string {
  const parts = new Array<string>(moves.length);
  for (let i = 0; i < moves.length; i++) {
    parts[i] = MOVE_NAMES[moves[i]];
  }
  return parts.join(" ");
}

export function parseMoves(str: string): number[] {
  const trimmed = str.trim();
  if (trimmed.length === 0) return [];
  const tokens = trimmed.split(/\s+/);
  const out = new Array<number>(tokens.length);
  for (let i = 0; i < tokens.length; i++) {
    const idx = MOVE_NAME_TO_INDEX.get(tokens[i]);
    if (idx === undefined) {
      throw new Error(`Unknown move '${tokens[i]}'`);
    }
    out[i] = idx;
  }
  return out;
}