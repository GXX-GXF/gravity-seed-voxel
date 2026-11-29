// world.js — the one hand-built map, generated from a fixed seed: a spawn island with trees and a
// stepped high point, a broken bridge, the seed grove on the far platform, the inverted island
// hanging overhead and the exit gate. It also owns the prop list (seed plants, sprouts, pods and
// the three crystal shards) and the dirty-chunk bookkeeping the mesher reads.

import { AIR, CRYSTAL, GATE, LEAF, SAND, SEAL, STONE, TURF, WOOD, isSolid } from './blocks.js';

export const SIZE = { x: 96, y: 64, z: 96 };
export const CHUNK = 16;
/** The islands' top block sits at y = 23, so 24 is the first air a player stands in. */
export const SURFACE = 24;

export const PROP_PLANT = 'plant';
export const PROP_SPROUT = 'sprout';
export const PROP_POD = 'pod';
export const PROP_CRYSTAL = 'crystal';

const SX = SIZE.x;
const SY = SIZE.y;
const SZ = SIZE.z;

/** A stable 0..1 hash of a lattice point, so every generated detail survives a reload. */
function hash(x, y, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(seed | 0, 1013904223);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const voxelIndex = (x, y, z) => (y * SZ + z) * SX + x;
const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`;

/** Mark a chunk — and any chunk whose faces touch this voxel — for a mesh rebuild. */
function touchChunk(dirty, x, y, z) {
  const cx = Math.floor(x / CHUNK);
  const cy = Math.floor(y / CHUNK);
  const cz = Math.floor(z / CHUNK);
  dirty.add(chunkKey(cx, cy, cz));
  const lx = x % CHUNK;
  const ly = y % CHUNK;
  const lz = z % CHUNK;
  if (lx === 0) dirty.add(chunkKey(cx - 1, cy, cz));
  if (lx === CHUNK - 1) dirty.add(chunkKey(cx + 1, cy, cz));
  if (ly === 0) dirty.add(chunkKey(cx, cy - 1, cz));
  if (ly === CHUNK - 1) dirty.add(chunkKey(cx, cy + 1, cz));
  if (lz === 0) dirty.add(chunkKey(cx, cy, cz - 1));
  if (lz === CHUNK - 1) dirty.add(chunkKey(cx, cy, cz + 1));
}

export function chunkKeyOf(cx, cy, cz) {
  return chunkKey(cx, cy, cz);
}

/**
 * Build the world. Everything is a pure function of `seed`: islands, trees, the mesa, the bridge
 * gap, the grove, the inverted island and the gate land in the same place on every load.
 */
export function createWorld(seed) {
  const voxels = new Uint8Array(SX * SY * SZ);
  const props = [];
  const dirty = new Set();

  const gate = { x: 74, z0: 29, z1: 31, y0: 24, y1: 30, open: false };

  const world = {
    seed,
    voxels,
    props,
    dirty,
    gate,
    size: SIZE,
    spawn: { x: 20.5, y: SURFACE, z: 32.5, yaw: Math.PI * 0.5, pitch: -0.08 },
    shards: [],

    get(x, y, z) {
      if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return AIR;
      return voxels[voxelIndex(x, y, z)];
    },
    set(x, y, z, block) {
      if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ) return;
      const i = voxelIndex(x, y, z);
      if (voxels[i] === block) return;
      voxels[i] = block;
      touchChunk(dirty, x, y, z);
    },
    solid(x, y, z) {
      return isSolid(world.get(x, y, z));
    },
    /** The y of the air directly above the highest block in a column (0 for an empty column). */
    surfaceAt(x, z) {
      for (let y = SY - 1; y >= 0; y -= 1) if (world.get(x, y, z) !== AIR) return y + 1;
      return 0;
    },
    /** Props still standing (harvested and collected ones are removed). */
    liveProps(kind) {
      return props.filter((p) => !p.dead && (kind === undefined || p.kind === kind));
    },
  };

  buildIsland(world, { cx: 26, cz: 32, rx: 16, rz: 16, top: 23, depth: 13, phase: 1.7 });
  buildIsland(world, { cx: 68, cz: 30, rx: 12, rz: 16, top: 23, depth: 15, phase: 4.2 });
  buildMesa(world, 14, 18);
  buildBridge(world);
  growTree(world, 20, 26, 4);
  growTree(world, 35, 39, 5);
  growTree(world, 63, 41, 4);
  buildInvertedIsland(world, { cx: 43, cz: 32, rx: 16, rz: 12, bottom: 38 });
  growHangingTree(world, 36, 26, 38);
  growHangingTree(world, 50, 39, 38);
  buildExitGate(world);
  plantSeedGrove(world);
  plantHangingGrove(world);
  addCrystalShards(world);

  return world;
}

/** A soft-edged island: grass on top, stone under it, sand where it thins out at the rim. */
function buildIsland(world, { cx, cz, rx, rz, top, depth, phase }) {
  const limit = Math.max(rx, rz) + 3;
  for (let x = cx - limit; x <= cx + limit; x += 1) {
    for (let z = cz - limit; z <= cz + limit; z += 1) {
      const dx = (x - cx) / rx;
      const dz = (z - cz) / rz;
      const d = Math.sqrt(dx * dx + dz * dz);
      const angle = Math.atan2(dz, dx);
      const wobble = 1 + 0.1 * Math.sin(angle * 3 + phase) + 0.06 * Math.sin(angle * 5 + phase * 2);
      const edge = d / wobble;
      if (edge > 1) continue;
      const rim = 1 - edge;
      const thickness = Math.max(2, Math.round(1 + rim * depth + hash(x, 0, z, world.seed) * 2));
      for (let k = 0; k < thickness; k += 1) {
        const y = top - k;
        let block = STONE;
        if (k === 0) block = TURF;
        else if (k <= 2 && rim < 0.18) block = SAND;
        else if (rim < 0.12 && hash(x, y, z, world.seed) < 0.5) block = SAND;
        world.set(x, y, z, block);
      }
    }
  }
}

/** A terraced high point on the spawn island: one-block steps all the way to the shard at its top. */
function buildMesa(world, cx, cz) {
  const steps = [
    { r: 8.2, top: 24 },
    { r: 6.8, top: 25 },
    { r: 5.4, top: 26 },
    { r: 4.0, top: 27 },
    { r: 2.6, top: 28 },
    { r: 1.5, top: 29 },
  ];
  for (let x = cx - 10; x <= cx + 10; x += 1) {
    for (let z = cz - 10; z <= cz + 10; z += 1) {
      const d = Math.hypot(x - cx, z - cz);
      let top = -1;
      for (const step of steps) if (d <= step.r) top = Math.max(top, step.top);
      if (top < 0) continue;
      const ground = world.surfaceAt(x, z);
      if (ground > top) continue;
      for (let y = ground; y <= top; y += 1) world.set(x, y, z, y === top ? TURF : STONE);
    }
  }
}

/** The crossing: a stone deck from the spawn island to the grove, snapped in half in the middle. */
function buildBridge(world) {
  for (let x = 36; x <= 58; x += 1) {
    for (let z = 30; z <= 32; z += 1) {
      world.set(x, 23, z, STONE);
      world.set(x, 24, z, AIR);
      world.set(x, 25, z, AIR);
    }
  }
  // The gap: seven blocks of nothing, edges ragged so it reads as broken rather than unfinished.
  for (let x = 46; x <= 52; x += 1) {
    for (let z = 29; z <= 33; z += 1) {
      world.set(x, 23, z, AIR);
      world.set(x, 24, z, AIR);
    }
  }
  world.set(45, 23, 30, AIR);
  world.set(53, 23, 32, AIR);
}

/** A trunk and a round canopy; `base` is the y of the ground block it grows out of. */
function growTree(world, x, z, height) {
  const base = world.surfaceAt(x, z) - 1;
  for (let i = 1; i <= height; i += 1) world.set(x, base + i, z, WOOD);
  const crown = base + height;
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dy = 0; dy <= 1; dy += 1) {
        const d = Math.abs(dx) + Math.abs(dz) + dy * 2;
        if (d > 3) continue;
        if (world.get(x + dx, crown + dy, z + dz) === AIR) world.set(x + dx, crown + dy, z + dz, LEAF);
      }
    }
  }
  world.set(x, crown + 2, z, LEAF);
}

/** The island overhead: flat grass underside at `bottom`, thickening upward, with a hanging tree. */
function buildInvertedIsland(world, { cx, cz, rx, rz, bottom }) {
  const limit = Math.max(rx, rz) + 3;
  for (let x = cx - limit; x <= cx + limit; x += 1) {
    for (let z = cz - limit; z <= cz + limit; z += 1) {
      const dx = (x - cx) / rx;
      const dz = (z - cz) / rz;
      const d = Math.sqrt(dx * dx + dz * dz);
      const angle = Math.atan2(dz, dx);
      const wobble = 1 + 0.08 * Math.sin(angle * 3 + 2.2) + 0.05 * Math.sin(angle * 5 + 0.7);
      const edge = d / wobble;
      if (edge > 1) continue;
      const rim = 1 - edge;
      const thickness = Math.max(2, Math.round(2 + rim * 5 + hash(x, 7, z, world.seed) * 1.5));
      for (let k = 0; k < thickness; k += 1) {
        const y = bottom + k;
        let block = STONE;
        if (k === 0) block = TURF;
        else if (k === thickness - 1 && hash(x, 3, z, world.seed) < 0.4) block = TURF;
        else if (hash(x, y, z, world.seed) < 0.05) block = CRYSTAL;
        world.set(x, y, z, block);
      }
    }
  }
}

/** A tree that grew the other way up: trunk down from `ceiling`, canopy at its bottom. */
function growHangingTree(world, x, z, ceiling) {
  const height = 4;
  for (let i = 1; i <= height; i += 1) world.set(x, ceiling - i, z, WOOD);
  const crown = ceiling - height;
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dy = 0; dy >= -1; dy -= 1) {
        if (Math.abs(dx) + Math.abs(dz) + dy * -2 > 3) continue;
        if (world.get(x + dx, crown + dy, z + dz) === AIR) world.set(x + dx, crown + dy, z + dz, LEAF);
      }
    }
  }
  world.set(x, crown - 2, z, LEAF);
}

/** The exit: a gold frame with a pale seal in the opening; three shards dissolve the seal. */
function buildExitGate(world) {
  const { x, z0, z1, y0, y1 } = world.gate;
  for (let z = z0 - 1; z <= z1 + 1; z += 1) {
    for (let y = y0; y <= y1 + 1; y += 1) {
      const frame = z === z0 - 1 || z === z1 + 1 || y === y1 + 1;
      world.set(x, y, z, frame ? GATE : SEAL);
    }
  }
  // A pair of gold posts behind the arch, so it reads as a built thing from the bridge.
  for (const z of [z0 - 2, z1 + 2]) {
    for (let y = y0; y <= y0 + 2; y += 1) world.set(x, y, z, GATE);
  }
}

/** Break the gate seal when the player has all three shards, and say so. */
export function openGate(world) {
  const { x, z0, z1, y0, y1, open } = world.gate;
  if (open) return false;
  for (let z = z0; z <= z1; z += 1) {
    for (let y = y0; y <= y1; y += 1) world.set(x, y, z, AIR);
  }
  world.gate.open = true;
  return true;
}

/** Gravity seeds grow on the far platform: glowing plants on the turf, each harvestable once. */
function plantSeedGrove(world) {
  const taken = new Set();
  for (let i = 0; i < 26; i += 1) {
    const x = 56 + Math.floor(hash(i, 11, 3, world.seed) * 17);
    const z = 14 + Math.floor(hash(i, 12, 5, world.seed) * 32);
    const key = `${x},${z}`;
    if (taken.has(key)) continue;
    if (x >= 70 && z >= 26 && z <= 34) continue; // keep the gate approach clear
    const ground = world.surfaceAt(x, z);
    if (ground !== SURFACE) continue;
    if (world.get(x, ground - 1, z) !== TURF) continue;
    taken.add(key);
    world.props.push({
      kind: PROP_PLANT,
      x: x + 0.5,
      y: ground,
      z: z + 0.5,
      phase: hash(i, 13, 7, world.seed) * Math.PI * 2,
      t: 0,
    });
  }
}

/**
 * Seeds also grow upside down beneath the inverted island, so a player who has flipped up can
 * always harvest another and plant it on the ceiling to come back down.
 */
function plantHangingGrove(world) {
  const spots = [
    [35, 26], [39, 40], [47, 25], [51, 37], [56, 32],
  ];
  for (const [x, z] of spots) {
    if (world.get(x, 38, z) === AIR) continue;
    world.props.push({
      kind: PROP_PLANT,
      x: x + 0.5,
      y: 37,
      z: z + 0.5,
      phase: hash(x, 21, z, world.seed) * Math.PI * 2,
      t: 0,
      dir: -1,
    });
  }
}

/** The three shards: spawn-island high point, the grove pedestal, and one under the inverted island. */
function addCrystalShards(world) {
  world.props.push({ kind: PROP_CRYSTAL, x: 14.5, y: 30.6, z: 18.5, index: 0, phase: 0.4, t: 0 });
  // A wood pedestal in the grove to lift the second shard into view from the bridge.
  world.set(68, 24, 22, WOOD);
  world.set(68, 25, 22, WOOD);
  world.set(67, 24, 22, STONE);
  world.props.push({ kind: PROP_CRYSTAL, x: 68.5, y: 27.0, z: 22.5, index: 1, phase: 2.1, t: 0 });
  world.props.push({ kind: PROP_CRYSTAL, x: 44.5, y: 36.8, z: 32.5, index: 2, phase: 4.3, t: 0 });
  world.shards = world.props.filter((p) => p.kind === PROP_CRYSTAL);
}
