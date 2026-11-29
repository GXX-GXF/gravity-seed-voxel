// mesher.js — turns one chunk of voxels into triangles. Faces between two solid blocks are
// dropped, the six directions get different shares of sky light, and each corner is darkened by
// the blocks tucked around it (ambient occlusion), so the blocks read as blocks without textures.

import { AIR, BLOCKS, FACE_LIGHT } from './blocks.js';
import { CHUNK, SIZE } from './world.js';

/**
 * One quad of a cube: `normal` is the face direction, `u` and `v` the two edge directions with
 * cross(u, v) === normal (so the triangles wind front-side-out), `light` the sky share the face gets.
 */
const FACES = [
  { normal: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], light: FACE_LIGHT.top, top: true },
  { normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], light: FACE_LIGHT.bottom, top: false, bottom: true },
  { normal: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], light: FACE_LIGHT.east, top: false },
  { normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], light: FACE_LIGHT.west, top: false },
  { normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], light: FACE_LIGHT.south, top: false },
  { normal: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], light: FACE_LIGHT.north, top: false },
];

/** The six vertices of a face quad, as (u, v) steps: the corners in two counter-clockwise triangles. */
const QUAD_VERTS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
  [1, 1],
  [0, 1],
];

/** How dark a corner is for 0..3 solid neighbours: three steps of contact shadow. */
const AO_SHADE = [0.56, 0.73, 0.87, 1];

function opaque(world, x, y, z) {
  return world.get(x, y, z) !== AIR;
}

/** A fixed per-voxel brightness wobble, so a field of one block is not one flat colour. */
function grain(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return 0.93 + (n - Math.floor(n)) * 0.13;
}

/** Count the two edge neighbours and the diagonal one, the usual voxel ambient-occlusion rule. */
function cornerOcclusion(world, x, y, z, normal, u, v, su, sv) {
  const ax = x + normal[0] + u[0] * su;
  const ay = y + normal[1] + u[1] * su;
  const az = z + normal[2] + u[2] * su;
  const bx = x + normal[0] + v[0] * sv;
  const by = y + normal[1] + v[1] * sv;
  const bz = z + normal[2] + v[2] * sv;
  const cx = ax + v[0] * sv;
  const cy = ay + v[1] * sv;
  const cz = az + v[2] * sv;
  const sideA = opaque(world, ax, ay, az) ? 1 : 0;
  const sideB = opaque(world, bx, by, bz) ? 1 : 0;
  if (sideA && sideB) return 0;
  return 3 - (sideA + sideB + (opaque(world, cx, cy, cz) ? 1 : 0));
}

/**
 * Build the triangles for the chunk at (cx, cy, cz). Returns { positions, colors, vertexCount }:
 * two Float32Arrays of xyz / rgb, six floats a vertex, ready for a WebGL buffer.
 */
export function buildChunkMesh(world, cx, cy, cz) {
  const positions = [];
  const colors = [];
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const z0 = cz * CHUNK;

  for (let x = x0; x < x0 + CHUNK; x += 1) {
    for (let y = y0; y < y0 + CHUNK; y += 1) {
      for (let z = z0; z < z0 + CHUNK; z += 1) {
        const block = world.get(x, y, z);
        if (block === AIR) continue;
        const def = BLOCKS[block];
        const open = def.glow > 0 ? 1 : 1;

        for (const face of FACES) {
          const nx = x + face.normal[0];
          const ny = y + face.normal[1];
          const nz = z + face.normal[2];
          if (opaque(world, nx, ny, nz)) continue;

          const base = face.top ? def.top : face.bottom ? (def.bottom ?? def.color) : def.color;
          const glow = def.glow;
          const sx = x + Math.max(face.normal[0], 0);
          const sy = y + Math.max(face.normal[1], 0);
          const sz = z + Math.max(face.normal[2], 0);

          for (const [cu, cv] of QUAD_VERTS) {
            const shade = glow > 0
              ? 1
              : face.light * AO_SHADE[cornerOcclusion(world, x, y, z, face.normal, face.u, face.v, cu ? 1 : -1, cv ? 1 : -1)];
            positions.push(
              sx + face.u[0] * cu + face.v[0] * cv,
              sy + face.u[1] * cu + face.v[1] * cv,
              sz + face.u[2] * cu + face.v[2] * cv,
            );
            const lit = shade * open * (glow > 0 ? 1 : grain(x, y, z));
            colors.push(
              Math.min(1, base[0] * lit + glow * 0.45),
              Math.min(1, base[1] * lit + glow * 0.4),
              Math.min(1, base[2] * lit + glow * 0.3),
            );
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    vertexCount: positions.length / 3,
  };
}

/** Every chunk coordinate the world has, as [cx, cy, cz] triples. */
export function chunkCoordinates() {
  const coords = [];
  for (let cx = 0; cx < SIZE.x / CHUNK; cx += 1) {
    for (let cy = 0; cy < SIZE.y / CHUNK; cy += 1) {
      for (let cz = 0; cz < SIZE.z / CHUNK; cz += 1) coords.push([cx, cy, cz]);
    }
  }
  return coords;
}
