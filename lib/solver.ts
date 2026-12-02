import * as cubieMod from "./cubie.ts";
import * as coordsMod from "./coords.ts";
import * as tablesMod from "./tables.ts";
import * as searchMod from "./search.ts";

export interface SolveOptions {
  maxLength?: number;
  maxNodes?: number;
  targetLength?: number;
}

export interface SolveResult {
  moves: string;
  length: number;
  verified: boolean;
}

interface CubieState {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

export const SOLVED_FACELETS = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const FACES = "URFDLB";
export const MOVE_NAMES = [
  "U", "U2", "U'", "R", "R2", "R'", "F", "F2", "F'",
  "D", "D2", "D'", "L", "L2", "L'", "B", "B2", "B'",
];
const MOVE_INDEX = new Map<string, number>(MOVE_NAMES.map((m, i) => [m, i]));
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IS_P2 = new Uint8Array([1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0]);
const UNCONJ_FACE = [
  [0, 1, 2, 3, 4, 5],
  [2, 0, 1, 5, 3, 4],
  [1, 2, 0, 4, 5, 3],
];
const CONJ_COLORS = ["URFDLB", "RFULBD", "FURBDL"];

const FACE_BASIS: readonly [readonly number[], readonly number[], readonly number[]][] = [
  [[0, 2, 0], [1, 0, 0], [0, 0, 1]],
  [[2, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[0, 0, 2], [1, 0, 0], [0, -1, 0]],
  [[0, -2, 0], [1, 0, 0], [0, 0, -1]],
  [[-2, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[0, 0, -2], [-1, 0, 0], [0, -1, 0]],
];

const FACE_MOVE_PERM: Uint8Array[] = [];
const CONJ_PERM: Uint8Array[] = [];

(function initFaceletGeometry() {
  const pos: [number, number, number][] = [];
  const keyToIdx = new Int8Array(125).fill(-1);
  const key = (x: number, y: number, z: number) => (x + 2) * 25 + (y + 2) * 5 + (z + 2);
  for (let f = 0; f < 6; f++) {
    const [n, r, d] = FACE_BASIS[f];
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        const x = n[0] + col * r[0] + row * d[0];
        const y = n[1] + col * r[1] + row * d[1];
        const z = n[2] + col * r[2] + row * d[2];
        const idx = pos.length;
        pos.push([x, y, z]);
        keyToIdx[key(x, y, z)] = idx;
      }
    }
  }
  const rotFns: ((x: number, y: number, z: number) => [number, number, number])[] = [
    (x, y, z) => (y >= 1 ? [-z, y, x] : [x, y, z]),
    (x, y, z) => (x >= 1 ? [x, z, -y] : [x, y, z]),
    (x, y, z) => (z >= 1 ? [y, -x, z] : [x, y, z]),
    (x, y, z) => (y <= -1 ? [z, y, -x] : [x, y, z]),
    (x, y, z) => (x <= -1 ? [x, -z, y] : [x, y, z]),
    (x, y, z) => (z <= -1 ? [-y, x, z] : [x, y, z]),
  ];
  for (let f = 0; f < 6; f++) {
    const p1 = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      const [x, y, z] = pos[i];
      const [nx, ny, nz] = rotFns[f](x, y, z);
      p1[keyToIdx[key(nx, ny, nz)]] = i;
    }
    const p2 = new Uint8Array(54);
    const p3 = new Uint8Array(54);
    for (let i = 0; i < 54; i++) p2[i] = p1[p1[i]];
    for (let i = 0; i < 54; i++) p3[i] = p1[p2[i]];
    FACE_MOVE_PERM.push(p1, p2, p3);
  }
  const s0 = new Uint8Array(54);
  const s1 = new Uint8Array(54);
  const s2 = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    s0[i] = i;
    const [x, y, z] = pos[i];
    s1[keyToIdx[key(y, z, x)]] = i;
  }
  for (let i = 0; i < 54; i++) s2[i] = s1[s1[i]];
  CONJ_PERM.push(s0, s1, s2);
})();

export function conjugateFacelets(facelets: string, axis: number): string {
  if (axis === 0) return facelets;
  const perm = CONJ_PERM[axis];