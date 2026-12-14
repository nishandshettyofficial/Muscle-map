import * as THREE from "three";

export type SdfEvaluator = (
  x: number,
  y: number,
  z: number
) => { dist: number; regionId: number };

const EDGE_TABLE = new Int32Array([
  0x0, 0x109, 0x203, 0x30a, 0x406, 0x50f, 0x605, 0x70c,
  0x80c, 0x905, 0xa0f, 0xb06, 0xc0a, 0xd03, 0xe09, 0xf00,
  0x190, 0x99, 0x393, 0x29a, 0x596, 0x49f, 0x795, 0x69c,
  0x99c, 0x895, 0xb9f, 0xa96, 0xd9a, 0xc93, 0xf99, 0xe90,
  0x230, 0x339, 0x33, 0x13a, 0x636, 0x73f, 0x435, 0x53c,
  0xa3c, 0xb35, 0x83f, 0x936, 0xe3a, 0xf33, 0xc39, 0xd30,
  0x3a0, 0x2a9, 0x1a3, 0xaa, 0x7a6, 0x6af, 0x5a5, 0x4ac,
  0xbac, 0xaa5, 0x9af, 0x8a6, 0xfaa, 0xea3, 0xda9, 0xca0,
  0x460, 0x569, 0x663, 0x76a, 0x66, 0x16f, 0x265, 0x36c,
  0xc6c, 0xd65, 0xe6f, 0xf66, 0x86a, 0x963, 0xa69, 0xb60,
  0x5f0, 0x4f9, 0x7f3, 0x6fa, 0x1f6, 0xff, 0x3f5, 0x2fc,
  0xdfc, 0xcf5, 0xfff, 0xef6, 0x9fa, 0x8f3, 0xbf9, 0xaf0,
  0x650, 0x759, 0x453, 0x55a, 0x256, 0x35f, 0x55, 0x15c,
  0xe5c, 0xf55, 0xc5f, 0xd56, 0xa5a, 0xb53, 0x859, 0x950,
  0x7c0, 0x6c9, 0x5c3, 0x4ca, 0x3c6, 0x2cf, 0x1c5, 0xcc,
  0xfcc, 0xec5, 0xdcf, 0xcc6, 0xbca, 0xac3, 0x9c9, 0x8c0,
  0x8c0, 0x9c9, 0xac3, 0xbca, 0xcc6, 0xdcf, 0xec5, 0xfcc,
  0xcc, 0x1c5, 0x2cf, 0x3c6, 0x4ca, 0x5c3, 0x6c9, 0x7c0,
  0x950, 0x859, 0xb53, 0xa5a, 0xd56, 0xc5f, 0xf55, 0xe5c,
  0x15c, 0x55, 0x35f, 0x256, 0x55a, 0x453, 0x759, 0x650,
  0xaf0, 0xbf9, 0x8f3, 0x9fa, 0xef6, 0xfff, 0xcf5, 0xdfc,
  0x2fc, 0x3f5, 0xff, 0x1f6, 0x6fa, 0x7f3, 0x4f9, 0x5f0,
  0xb60, 0xa69, 0x963, 0x86a, 0xf66, 0xe6f, 0xd65, 0xc6c,
  0x36c, 0x265, 0x16f, 0x66, 0x76a, 0x663, 0x569, 0x460,
  0xca0, 0xda9, 0xea3, 0xfaa, 0x8a6, 0x9af, 0xaa5, 0xbac,
  0x4ac, 0x5a5, 0x6af, 0x7a6, 0xaa, 0x1a3, 0x2a9, 0x3a0,
  0xd30, 0xc39, 0xf33, 0xe3a, 0x936, 0x83f, 0xb35, 0xa3c,
  0x53c, 0x435, 0x73f, 0x636, 0x13a, 0x33, 0x339, 0x230,
  0xe90, 0xf99, 0xc93, 0xd9a, 0xa96, 0xb9f, 0x895, 0x99c,
  0x69c, 0x795, 0x49f, 0x596, 0x29a, 0x393, 0x99, 0x190,
  0xf00, 0xe09, 0xd03, 0xc0a, 0xb06, 0xa0f, 0x905, 0x80c,
  0x70c, 0x605, 0x50f, 0x406, 0x30a, 0x203, 0x109, 0x0,
]);

const EDGE_VERTICES: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const CORNER_OFFSETS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];

export function extractSdfSurface(
  sdf: SdfEvaluator,
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
  },
  resolution: [number, number, number]
): THREE.BufferGeometry {
  const [nx, ny, nz] = resolution;
  const [minX, minY, minZ] = bounds.min;
  const [maxX, maxY, maxZ] = bounds.max;
  const dx = (maxX - minX) / nx;
  const dy = (maxY - minY) / ny;
  const dz = (maxZ - minZ) / nz;

  const strideY = nx + 1;
  const strideZ = (nx + 1) * (ny + 1);
  const field = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));

  for (let iz = 0; iz <= nz; iz++) {
    const z = minZ + iz * dz;
    for (let iy = 0; iy <= ny; iy++) {
      const y = minY + iy * dy;
      const rowOffset = iz * strideZ + iy * strideY;
      for (let ix = 0; ix <= nx; ix++) {
        const x = minX + ix * dx;
        field[rowOffset + ix] = sdf(x, y, z).dist;
      }
    }
  }

  const cellVertexIndex = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const regionIds: number[] = [];
  const eps = Math.min(dx, dy, dz) * 0.5;

  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        let mask = 0;
        const vals = new Float32Array(8);
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = CORNER_OFFSETS[c];
          const v = field[(iz + oz) * strideZ + (iy + oy) * strideY + (ix + ox)];
          vals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        const edges = EDGE_TABLE[mask];
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;

        for (let e = 0; e < 12; e++) {
          if ((edges & (1 << e)) === 0) continue;
          const [c0, c1] = EDGE_VERTICES[e];
          const v0 = vals[c0];
          const v1 = vals[c1];
          const denom = v0 - v1;
          const t = Math.abs(denom) > 1e-6 ? v0 / denom : 0.5;
          const [ox0, oy0, oz0] = CORNER_OFFSETS[c0];
          const [ox1, oy1, oz1] = CORNER_OFFSETS[c1];
          sx += ox0 + t * (ox1 - ox0);
          sy += oy0 + t * (oy1 - oy0);
          sz += oz0 + t * (oz1 - oz0);
          count++;
        }
        if (count === 0) continue;

        const vx = minX + (ix + sx / count) * dx;
        const vy = minY + (iy + sy / count) * dy;
        const vz = minZ + (iz + sz / count) * dz;

        const vIdx = positions.length / 3;
        cellVertexIndex[iz * nx * ny + iy * nx + ix] = vIdx;
        positions.push(vx, vy, vz);

        const gx = sdf(vx + eps, vy, vz).dist - sdf(vx - eps, vy, vz).dist;
        const gy = sdf(vx, vy + eps, vz).dist - sdf(vx, vy - eps, vz).dist;
        const gz = sdf(vx, vy, vz + eps).dist - sdf(vx, vy, vz - eps).dist;
        const glen = Math.hypot(gx, gy, gz) || 1;
        normals.push(gx / glen, gy / glen, gz / glen);

        regionIds.push(sdf(vx, vy, vz).regionId);
      }
    }
  }

  const indices: number[] = [];
  const cellIdx = (x: number, y: number, z: number) => z * nx * ny + y * nx + x;

  for (let iz = 1; iz < nz; iz++) {
    for (let iy = 1; iy < ny; iy++) {
      for (let ix = 1; ix < nx; ix++) {
        const v0 = field[iz * strideZ + iy * strideY + ix];
        if (ix < nx) {
          const v1 = field[iz * strideZ + iy * strideY + (ix + 1)];
          if ((v0 < 0) !== (v1 < 0)) {
            const a = cellVertexIndex[cellIdx(ix, iy - 1, iz - 1)];
            const b = cellVertexIndex[cellIdx(ix, iy, iz - 1)];
            const c = cellVertexIndex[cellIdx(ix, iy, iz)];
            const d = cellVertexIndex[cellIdx(ix, iy - 1, iz)];
            if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
              if (v0 < 0) indices.push(a, b, c, a, c, d);
              else indices.push(a, c, b, a, d, c);
            }
          }
        }
        if (iy < ny) {
          const v1 = field[iz * strideZ + (iy + 1) * strideY + ix];
          if ((v0 < 0) !== (v1 < 0)) {
            const a = cellVertexIndex[cellIdx(ix - 1, iy, iz - 1)];
            const b = cellVertexIndex[cellIdx(ix - 1, iy, iz)];
            const c = cellVertexIndex[cellIdx(ix, iy, iz)];
            const d = cellVertexIndex[cellIdx(ix, iy, iz - 1)];
            if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
              if (v0 < 0) indices.push(a, b, c, a, c, d);
              else indices.push(a, c, b, a, d, c);
            }
          }
        }
        if (iz < nz) {
          const v1 = field[(iz + 1) * strideZ + iy * strideY + ix];
          if ((v0 < 0) !== (v1 < 0)) {
            const a = cellVertexIndex[cellIdx(ix - 1, iy - 1, iz)];
            const b = cellVertexIndex[cellIdx(ix, iy - 1, iz)];
            const c = cellVertexIndex[cellIdx(ix, iy, iz)];
            const d = cellVertexIndex[cellIdx(ix - 1, iy, iz)];
            if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
              if (v0 < 0) indices.push(a, b, c, a, c, d);
              else indices.push(a, c, b, a, d, c);
            }
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aRegionId", new THREE.Float32BufferAttribute(regionIds, 1));
  geometry.setIndex(indices);
  return geometry;
}
