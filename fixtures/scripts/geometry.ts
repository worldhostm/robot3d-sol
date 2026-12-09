/**
 * 프로그램 생성 기하 (mm 단위, 원점 중심). 모두 삼각형 인덱스 메시.
 * CAD 변환 결과를 흉내 내기 위해 곡면은 세그먼트 수가 많고 평면은 적다.
 */

export interface Geo {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

export type Axis = 'x' | 'y' | 'z';

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  idx: number[] = [];
  vertex(p: [number, number, number], n: [number, number, number]): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  build(): Geo {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      indices: new Uint32Array(this.idx),
    };
  }
}

/** 로컬 (radial u, radial v, axial w) → 축 정렬 */
function orient(axis: Axis, u: number, v: number, w: number): [number, number, number] {
  if (axis === 'y') return [u, w, v];
  if (axis === 'x') return [w, u, v];
  return [u, v, w];
}

export function cylinder(radius: number, height: number, axis: Axis, radial: number, heightSegs = 1): Geo {
  const b = new Builder();
  const half = height / 2;
  // 측면
  const ring: number[][] = [];
  for (let h = 0; h <= heightSegs; h++) {
    const w = -half + (height * h) / heightSegs;
    const row: number[] = [];
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      row.push(b.vertex(orient(axis, radius * c, radius * s, w), orient(axis, c, s, 0)));
    }
    ring.push(row);
  }
  for (let h = 0; h < heightSegs; h++) {
    for (let i = 0; i < radial; i++) {
      b.quad(ring[h]![i]!, ring[h]![i + 1]!, ring[h + 1]![i + 1]!, ring[h + 1]![i]!);
    }
  }
  // 캡
  for (const sign of [-1, 1] as const) {
    const w = sign * half;
    const n = orient(axis, 0, 0, sign);
    const center = b.vertex(orient(axis, 0, 0, w), n);
    const rim: number[] = [];
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      rim.push(b.vertex(orient(axis, radius * Math.cos(a), radius * Math.sin(a), w), n));
    }
    for (let i = 0; i < radial; i++) {
      if (sign > 0) b.tri(center, rim[i]!, rim[i + 1]!);
      else b.tri(center, rim[i + 1]!, rim[i]!);
    }
  }
  return b.build();
}

export function box(sx: number, sy: number, sz: number): Geo {
  const b = new Builder();
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const faces: Array<{ n: [number, number, number]; v: [number, number, number][] }> = [
    { n: [1, 0, 0], v: [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]] },
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
  ];
  for (const f of faces) {
    const ids = f.v.map((p) => b.vertex(p, f.n));
    b.quad(ids[0]!, ids[1]!, ids[2]!, ids[3]!);
  }
  return b.build();
}

/** 토러스(감속기 링). axis = 링의 회전축 */
export function torus(radius: number, tube: number, axis: Axis, radial: number, tubular: number): Geo {
  const b = new Builder();
  const grid: number[][] = [];
  for (let j = 0; j <= tubular; j++) {
    const v = (j / tubular) * Math.PI * 2;
    const row: number[] = [];
    for (let i = 0; i <= radial; i++) {
      const u = (i / radial) * Math.PI * 2;
      const cx = Math.cos(u) * (radius + tube * Math.cos(v));
      const cy = Math.sin(u) * (radius + tube * Math.cos(v));
      const cw = tube * Math.sin(v);
      const nx = Math.cos(u) * Math.cos(v);
      const ny = Math.sin(u) * Math.cos(v);
      const nw = Math.sin(v);
      row.push(b.vertex(orient(axis, cx, cy, cw), orient(axis, nx, ny, nw)));
    }
    grid.push(row);
  }
  for (let j = 0; j < tubular; j++) {
    for (let i = 0; i < radial; i++) {
      b.quad(grid[j]![i]!, grid[j + 1]![i]!, grid[j + 1]![i + 1]!, grid[j]![i + 1]!);
    }
  }
  return b.build();
}

/** 육각 머리 + 원통 몸통 볼트 (머리가 +축 방향) */
export function bolt(shaftRadius: number, shaftLength: number, headRadius: number, headHeight: number, axis: Axis, radial: number): Geo {
  const shaft = cylinder(shaftRadius, shaftLength, axis, radial);
  const head = cylinder(headRadius, headHeight, axis, 6);
  return merge([
    translate(shaft, orient(axis, 0, 0, -headHeight / 2)),
    translate(head, orient(axis, 0, 0, shaftLength / 2)),
  ]);
}

export function translate(g: Geo, d: [number, number, number]): Geo {
  const p = new Float32Array(g.positions);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = p[i]! + d[0];
    p[i + 1] = p[i + 1]! + d[1];
    p[i + 2] = p[i + 2]! + d[2];
  }
  return { positions: p, normals: g.normals, indices: g.indices };
}

export function merge(parts: Geo[]): Geo {
  let vCount = 0;
  let iCount = 0;
  for (const g of parts) {
    vCount += g.positions.length;
    iCount += g.indices.length;
  }
  const positions = new Float32Array(vCount);
  const normals = new Float32Array(vCount);
  const indices = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  for (const g of parts) {
    positions.set(g.positions, vo);
    normals.set(g.normals, vo);
    const base = vo / 3;
    for (let i = 0; i < g.indices.length; i++) indices[io + i] = g.indices[i]! + base;
    vo += g.positions.length;
    io += g.indices.length;
  }
  return { positions, normals, indices };
}

export function bounds(g: Geo): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const p = g.positions;
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min, max };
}

export function triangleCount(g: Geo): number {
  return g.indices.length / 3;
}
