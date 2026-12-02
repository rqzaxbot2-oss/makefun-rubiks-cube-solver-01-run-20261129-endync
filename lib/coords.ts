export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_SLICE_SORTED = 11880;
export const N_PERM4 = 24;
export const N_COMB = 70;
export const N_COMBP = 140;
export const N_CORNER_PERM = 40320;
export const N_UD_EDGE_PERM = 40320;
export const N_UD_EDGES_P2 = 1680;
export const N_FLIPSLICE = N_FLIP * N_SLICE;
export const N_PARITY = 2;

export interface MutableIndexable {
  readonly length: number;
  [index: number]: number;
}

export interface CubieState {
  cp: MutableIndexable;
  co: MutableIndexable;
  ep: MutableIndexable;
  eo: MutableIndexable;
}

export interface Phase1Coords {
  twist: number;
  flip: number;
  slice: number;
}

export interface Phase2Coords {
  cperm: number;
  eperm: number;
  sperm: number;
  ccombP: number;
  ecombP: number;
}

const CNK_STRIDE = 13;
const CNK = new Int32Array(CNK_STRIDE * CNK_STRIDE);
for (let n = 0; n <= 12; n++) {
  CNK[n * CNK_STRIDE] = 1;
  for (let k = 1; k <= n; k++) {
    CNK[n * CNK_STRIDE + k] =
      CNK[(n - 1) * CNK_STRIDE + (k - 1)] + CNK[(n - 1) * CNK_STRIDE + k];
  }
}

export const FACT = new Int32Array(13);
FACT[0] = 1;
for (let i = 1; i <= 12; i++) {
  FACT[i] = FACT[i - 1] * i;
}

export function cnk(n: number, k: number): number {
  if (k < 0 || k > n || n < 0 || n > 12) return 0;
  return CNK[n * CNK_STRIDE + k];
}

const permDigits = new Uint8Array(12);
const permPool = new Uint8Array(12);
const edge4Buf = new Uint8Array(4);
const mergeBuf = new Int8Array(8);

const D_EDGE_SLOTS = new Uint8Array([4, 5, 6, 7, 0, 1, 2, 3, 8, 9, 10, 11]);
const D_OTHER_EDGES = new Uint8Array([0, 1, 2, 3, 8, 9, 10, 11]);

export function encodePerm(
  arr: ArrayLike<number>,
  len: number,
  offset = 0,
): number {
  let idx = 0;
  for (let i = 0; i < len - 1; i++) {
    let smaller = 0;
    const v = arr[offset + i];
    for (let j = i + 1; j < len; j++) {
      if (arr[offset + j] < v) smaller++;
    }
    idx = (idx + smaller) * (len - 1 - i);
  }
  return idx;
}

export function decodePerm(
  coord: number,
  len: number,
  out: MutableIndexable,
  offset = 0,
  baseVal = 0,
): void {
  let rem = coord;
  for (let i = len - 2; i >= 0; i--) {
    const base = len - i;
    const d = rem % base;
    permDigits[i] = d;
    rem = (rem - d) / base;
  }
  permDigits[len - 1] = 0;

  for (let i = 0; i < len; i++) {
    permPool[i] = baseVal + i;
  }

  let poolLen = len;
  for (let i = 0; i < len; i++) {
    const pick = permDigits[i];
    out[offset + i] = permPool[pick];
    poolLen--;
    for (let j = pick; j < poolLen; j++) {
      permPool[j] = permPool[j + 1];
    }
  }
}

export function permParity(
  arr: ArrayLike<number>,
  len: number,
  offset = 0,
): number {
  let inv = 0;
  for (let i = 0; i < len - 1; i++) {
    const v = arr[offset + i];
    for (let j = i + 1; j < len; j++) {
      if (arr[offset + j] < v) inv++;
    }
  }
  return inv & 1;
}

export function permCoordParity(coord: number, len: number): number {
  let rem = coord;
  let sum = 0;
  for (let i = len - 2; i >= 0; i--) {
    const base = len - i;
    const d = rem % base;
    sum += d;
    rem = (rem - d) / base;
  }
  return sum & 1;
}

export function getCornerParity(cp: ArrayLike<number>): number {
  return permParity(cp, 8, 0);
}

export function getEdgeParity(ep: ArrayLike<number>): number {
  return permParity(ep, 12, 0);
}

export function getUDEdgeParity(ep: ArrayLike<number>): number {
  return permParity(ep, 8, 0);
}

export function getSliceParity(ep: ArrayLike<number>): number {
  return permParity(ep, 4, 8);
}

export function getTwist(co: ArrayLike<number>): number {
  let twist = 0;
  for (let i = 0; i < 7; i++) {
    twist = twist * 3 + co[i];
  }
  return twist;
}

export function setTwist(co: MutableIndexable, twist: number): void {
  let rem = twist;
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    const v = rem % 3;
    co[i] = v;
    sum += v;
    rem = (rem - v) / 3;
  }
  co[7] = (3 - (sum % 3)) % 3;
}

export function getFlip(eo: ArrayLike<number>): number {
  let flip = 0;
  for (let i = 0; i < 11; i++) {
    flip = (flip << 1) | eo[i];
  }
  return flip;
}

export function setFlip(eo: MutableIndexable, flip: number): void {
  let rem = flip;
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const v = rem & 1;
    eo[i] = v;
    parity ^= v;
    rem >>= 1;
  }
  eo[11] = parity;
}

export function getSlice(ep: ArrayLike<number>): number {
  let a = 0;
  let x = 0;
  for (let j = 11; j >= 0; j--) {
    if (ep[j] >= 8) {
      a += CNK[(11 - j) * CNK_STRIDE + (x + 1)];
      x++;
    }
  }
  return a;
}

export function setSlice(ep: MutableIndexable, slice: number): void {
  let rem = slice;
  let x = 4;
  let sliceEdge = 8;
  let otherEdge = 0;
  for (let j = 0; j < 12; j++) {
    const c = x > 0 ? CNK[(11 - j) * CNK_STRIDE + x] : 1000;
    if (x > 0 && rem >= c) {
      rem -= c;
      ep[j] = sliceEdge++;
      x--;
    } else {
      ep[j] = otherEdge++;
    }
  }
}

export function getSliceSorted(ep: ArrayLike<number>): number {
  let a = 0;
  let x = 0;
  for (let j = 11; j >= 0; j--) {
    const e = ep[j];
    if (e >= 8) {
      a += CNK[(11 - j) * CNK_STRIDE + (x + 1)];
      edge4Buf[3 - x] = e;
      x++;
    }
  }
  return a * N_PERM4 + encodePerm(edge4Buf, 4);
}

export function setSliceSorted(ep: MutableIndexable, coord: number): void {
  const perm = coord % N_PERM4;
  let rem = (coord - perm) / N_PERM4;
  decodePerm(perm, 4, edge4Buf, 0, 8);
  let x = 4;
  let sIdx = 0;
  let oIdx = 0;
  for (let j = 0; j < 12; j++) {
    const c = x > 0 ? CNK[(11 - j) * CNK_STRIDE + x] : 1000;
    if (x > 0 && rem >= c) {
      rem -= c;
      ep[j] = edge4Buf[sIdx++];
      x--;
    } else {
      ep[j] = oIdx++;
    }
  }
}

export function getUEdges(ep: ArrayLike<number>): number {
  let a = 0;
  let x = 0;
  for (let j = 0; j < 12; j++) {
    const e = ep[j];
    if (e < 4) {
      a += CNK[j * CNK_STRIDE + (x + 1)];
      edge4Buf[x] = e;
      x++;
    }
  }
  return a * N_PERM4 + encodePerm(edge4Buf, 4);
}

export function setUEdges(ep: MutableIndexable, coord: number): void {
  const perm = coord % N_PERM4;
  let rem = (coord - perm) / N_PERM4;
  decodePerm(perm, 4, edge4Buf, 0, 0);
  let x = 4;
  let oVal = 11;
  for (let j = 11; j >= 0; j--) {
    const c = x > 0 ? CNK[j * CNK_STRIDE + x] : 1000;
    if (x > 0 && rem >= c) {
      rem -= c;
      x--;
      ep[j] = edge4Buf[x];
    } else {
      ep[j] = oVal--;
    }
  }
}

export function getDEdges(ep: ArrayLike<number>): number {
  let a = 0;
  let x = 0;
  for (let j = 0; j < 12; j++) {
    const e = ep[D_EDGE_SLOTS[j]];
    if (e >= 4 && e < 8) {
      a += CNK[j * CNK_STRIDE + (x + 1)];
      edge4Buf[x] = e;
      x++;
    }
  }
  return a * N_PERM4 + encodePerm(edge4Buf, 4);
}

export function setDEdges(ep: MutableIndexable, coord: number): void {
  const perm = coord % N_PERM4;
  let rem = (coord - perm) / N_PERM4;
  decodePerm(perm, 4, edge4Buf, 0, 4);
  let x = 4;
  let oIdx = 7;
  for (let j = 11; j >= 0; j--) {
    const slot = D_EDGE_SLOTS[j];
    const c = x > 0 ? CNK[j * CNK_STRIDE + x] : 1000;
    if (x > 0 && rem >= c) {
      rem -= c;
      x--;
      ep[slot] = edge4Buf[x];
    } else {
      ep[slot] = D_OTHER_EDGES[oIdx--];
    }
  }
}

export function mergeUDEdges(uEdges: number, dEdges: number): number {
  if (uEdges < 0 || uEdges >= N_UD_EDGES_P2 || dEdges < 0 || dEdges >= N_UD_EDGES_P2) {
    return -1;
  }
  mergeBuf.fill(-1);

  const uPerm = uEdges % N_PERM4;
  let uRem = (uEdges - uPerm) / N_PERM4;
  decodePerm(uPerm, 4, edge4Buf, 0, 0);
  let x = 4;
  for (let j = 7; j >= 0; j--) {
    const c = x > 0 ? CNK[j * CNK_STRIDE + x] : 1000;
    if (x > 0 && uRem >= c) {
      uRem -= c;
      x--;
      mergeBuf[j] = edge4Buf[x];
    }
  }

  const dPerm = dEdges % N_PERM4;
  let dRem = (dEdges - dPerm) / N_PERM4;
  decodePerm(dPerm, 4, edge4Buf, 0, 4);
  x = 4;
  for (let j = 7; j >= 0; j--) {
    const c = x > 0 ? CNK[j * CNK_STRIDE + x] : 1000;
    if (x > 0 && dRem >= c) {
      dRem -= c;
      x--;
      const slot = D_EDGE_SLOTS[j];
      if (mergeBuf[slot] !== -1) return -1;
      mergeBuf[slot] = edge4Buf[x];
    }
  }

  return encodePerm(mergeBuf, 8);
}

export function getCornerPerm(cp: ArrayLike<number>): number {
  return encodePerm(cp, 8, 0);
}

export function setCornerPerm(cp: MutableIndexable, coord: number): void {
  decodePerm(coord, 8, cp, 0, 0);
}

export function getUDEdgePerm(ep: ArrayLike<number>): number {
  return encodePerm(ep, 8, 0);
}

export function setUDEdgePerm(ep: MutableIndexable, coord: number): void {
  decodePerm(coord, 8, ep, 0, 0);
}

export function getSlicePerm(ep: ArrayLike<number>): number {
  return encodePerm(ep, 4, 8);
}

export function setSlicePerm(ep: MutableIndexable, coord: number): void {
  decodePerm(coord, 4, ep, 8, 8);
}

export function getComb4Of8(arr: ArrayLike<number>): number {
  let a = 0;
  let x = 0;
  for (let j = 0; j < 8; j++) {
    if (arr[j] < 4) {
      a += CNK[j * CNK_STRIDE + (x + 1)];
      x++;
    }
  }
  return a;
}

export function setComb4Of8(arr: MutableIndexable, comb: number): void {
  let rem = comb;
  let x = 4;
  let uVal = 3;
  let dVal = 7;
  for (let j = 7; j >= 0; j--) {
    const c = x > 0 ? CNK[j * CNK_STRIDE + x] : 1000;
    if (x > 0 && rem >= c) {
      rem -= c;
      x--;
      arr[j] = uVal--;
    } else {
      arr[j] = dVal--;
    }
  }
}

function setCombP4Of8(arr: MutableIndexable, combP: number): void {
  setComb4Of8(arr, combP >> 1);
  if (permParity(arr, 8, 0) !== (combP & 1)) {
    let first = -1;
    for (let j = 0; j < 8; j++) {
      if (arr[j] >= 4) {
        if (first < 0) {
          first = j;
        } else {
          const tmp = arr[first];
          arr[first] = arr[j];
          arr[j] = tmp;
          return;
        }
      }
    }
  }
}

export function getCComb(cp: ArrayLike<number>): number {
  return getComb4Of8(cp);
}

export function setCComb(cp: MutableIndexable, comb: number): void {
  setComb4Of8(cp, comb);
}

export function getCCombP(cp: ArrayLike<number>): number {
  return (getComb4Of8(cp) << 1) | permParity(cp, 8, 0);
}

export function setCCombP(cp: MutableIndexable, combP: number): void {
  setCombP4Of8(cp, combP);
}

export function getEComb(ep: ArrayLike<number>): number {
  return getComb4Of8(ep);
}

export function setEComb(ep: MutableIndexable, comb: number): void {
  setComb4Of8(ep, comb);
}

export function getECombP(ep: ArrayLike<number>): number {
  return (getComb4Of8(ep) << 1) | permParity(ep, 8, 0);
}

export function setECombP(ep: MutableIndexable, combP: number): void {
  setCombP4Of8(ep, combP);
}

export function packFlipSlice(flip: number, slice: number): number {
  return (slice << 11) | flip;
}

export function unpackFlip(flipSlice: number): number {
  return flipSlice & 0x7ff;
}

export function unpackSlice(flipSlice: number): number {
  return flipSlice >>> 11;
}

export function getFlipSlice(cubie: CubieState): number {
  return packFlipSlice(getFlip(cubie.eo), getSlice(cubie.ep));
}

export function setFlipSlice(cubie: CubieState, flipSlice: number): void {
  setFlip(cubie.eo, unpackFlip(flipSlice));
  setSlice(cubie.ep, unpackSlice(flipSlice));
}

export function getPhase1Coords(cubie: CubieState): Phase1Coords {
  return {
    twist: getTwist(cubie.co),
    flip: getFlip(cubie.eo),
    slice: getSlice(cubie.ep),
  };
}

export function getPhase2Coords(cubie: CubieState): Phase2Coords {
  return {
    cperm: getCornerPerm(cubie.cp),
    eperm: getUDEdgePerm(cubie.ep),
    sperm: getSlicePerm(cubie.ep),
    ccombP: getCCombP(cubie.cp),
    ecombP: getECombP(cubie.ep),
  };
}