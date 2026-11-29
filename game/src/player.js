// player.js — the body the camera rides in: walking, jumping under either gravity, the one-block
// step up that keeps terraces pleasant, and the two rays the player acts with (what is under the
// crosshair to mine, and where the next block would go).

import { AIR, BLOCKS } from './blocks.js';
import { BODY, boxBlocked, hasSupport, moveBody, rayHitsBox, raycastVoxel } from './physics.js';

const WALK_SPEED = 5.6;
const GRAVITY_ACCEL = 26;
const JUMP_SPEED = 8.6;
const MAX_FALL = 30;
const REACH = 5.6;
const BODY_CENTER = BODY.height * 0.5;

export function createPlayer(spawn) {
  return {
    x: spawn.x,
    y: spawn.y + 0.05,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: spawn.pitch ?? -0.08,
    onGround: false,
    bob: 0,
    swing: 0,
    flips: 0,
  };
}

/** Yaw and pitch that point from one place toward another, for staged cameras. */
export function anglesToward(from, to) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz) || 1;
  return {
    yaw: Math.atan2(dx / length, -dz / length),
    pitch: Math.asin(Math.max(-1, Math.min(1, dy / length))),
  };
}

/** Unit vector the camera looks along, from yaw (0 faces -Z) and pitch. */
export function lookDirection(player) {
  const cosPitch = Math.cos(player.pitch);
  return [Math.sin(player.yaw) * cosPitch, Math.sin(player.pitch), -Math.cos(player.yaw) * cosPitch];
}

/** Where the eye sits: just under the head, whichever way up the body is standing. */
export function eyePosition(player, gravityDir) {
  const eye = gravityDir > 0 ? BODY.eye : 0.2;
  return [player.x, player.y + eye, player.z];
}

/** The middle of the body, used for picking up shards. */
export function bodyCenter(player) {
  return [player.x, player.y + BODY_CENTER, player.z];
}

/**
 * One fixed step of walking. `controls` is { forward, strafe, jump } with forward/strafe in -1..1.
 * Gravity points by `gravityDir` (+1 pulls down, -1 pulls up), so the same code flips with it.
 */
export function updatePlayer(player, world, gravityDir, controls, dt) {
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  let wishX = sin * controls.forward + cos * controls.strafe;
  let wishZ = -cos * controls.forward + sin * controls.strafe;
  const wishLength = Math.hypot(wishX, wishZ);
  if (wishLength > 1e-4) {
    wishX /= wishLength;
    wishZ /= wishLength;
  } else {
    wishX = 0;
    wishZ = 0;
  }

  const grip = player.onGround ? 16 : 5;
  const blend = Math.min(1, grip * dt);
  player.vx += (wishX * WALK_SPEED - player.vx) * blend;
  player.vz += (wishZ * WALK_SPEED - player.vz) * blend;

  if (controls.jump && player.onGround) {
    player.vy = gravityDir * JUMP_SPEED;
    player.onGround = false;
  }
  player.vy -= gravityDir * GRAVITY_ACCEL * dt;
  player.vy = Math.max(-MAX_FALL, Math.min(MAX_FALL, player.vy));

  const dx = player.vx * dt;
  const dy = player.vy * dt;
  const dz = player.vz * dt;
  const groundedBefore = player.onGround;
  const hits = advance(player, world, dx, dy, dz, groundedBefore);

  if (hits.hitY) player.vy = 0;
  if (hits.hitX) player.vx *= 0.4;
  if (hits.hitZ) player.vz *= 0.4;
  player.onGround = hasSupport(world, player, gravityDir);
  const speed = Math.hypot(player.vx, player.vz);
  player.bob += dt * speed * 1.9;
  player.swing = Math.max(0, player.swing - dt * 4);
}

/** Move; if a horizontal wall stops us while standing, try the same move one block higher. */
function advance(player, world, dx, dy, dz, wasGrounded) {
  const saved = { x: player.x, y: player.y, z: player.z };
  const hits = moveBody(world, player, dx, dy, dz);
  if (!wasGrounded || (!hits.hitX && !hits.hitZ)) return hits;
  if (Math.abs(dx) + Math.abs(dz) < 1e-5) return hits;
  if (boxBlocked(world, saved.x, saved.y + 1.02, saved.z)) return hits;

  const raised = { x: saved.x, y: saved.y + 1.02, z: saved.z };
  const raisedHits = moveBody(world, raised, dx, dy, dz);
  if (raisedHits.hitX || raisedHits.hitZ || boxBlocked(world, raised.x, raised.y, raised.z)) return hits;
  player.x = raised.x;
  player.y = raised.y;
  player.z = raised.z;
  return raisedHits;
}

/**
 * What is under the crosshair: the nearest of a solid voxel and a harvestable prop within reach.
 * Returns { voxel, prop, distance } with either part possibly null.
 */
export function aimAt(world, player, gravityDir) {
  const origin = eyePosition(player, gravityDir);
  const direction = lookDirection(player);
  const voxel = raycastVoxel(world, origin, direction, REACH);
  let prop = null;
  let propDistance = Infinity;
  for (const candidate of world.liveProps()) {
    if (candidate.kind === 'crystal') continue;
    const distance = rayHitsBox(origin, direction, [candidate.x, candidate.y + 0.5, candidate.z], 0.42);
    if (distance < propDistance) {
      propDistance = distance;
      prop = candidate;
    }
  }
  if (prop && propDistance > REACH) prop = null;
  const voxelDistance = voxel ? voxel.distance : Infinity;
  if (prop && propDistance < voxelDistance) return { voxel: null, prop, distance: propDistance };
  if (!voxel) return { voxel: null, prop: null, distance: Infinity };
  return { voxel, prop: null, distance: voxelDistance };
}

/** The empty cell a placed block would fill, or null if the target cell is not free. */
export function placementCell(world, player, gravityDir, hit) {
  if (!hit || !hit.voxel) return null;
  const cell = {
    x: hit.voxel.x + hit.voxel.face[0],
    y: hit.voxel.y + hit.voxel.face[1],
    z: hit.voxel.z + hit.voxel.face[2],
  };
  if (world.get(cell.x, cell.y, cell.z) !== AIR) return null;
  // Refuse a block that would grow inside the player.
  const insideX = player.x + BODY.radius > cell.x && player.x - BODY.radius < cell.x + 1;
  const insideZ = player.z + BODY.radius > cell.z && player.z - BODY.radius < cell.z + 1;
  const insideY = player.y + BODY.height > cell.y && player.y < cell.y + 1;
  if (insideX && insideY && insideZ) return null;
  return cell;
}

/** Colour of the block under the crosshair, for particles and the mining sound. */
export function blockShade(blockId) {
  const def = BLOCKS[blockId];
  return def ? def.color : [1, 1, 1];
}
