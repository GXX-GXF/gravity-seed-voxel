// shots.js — the four screenshot scenes behind ?shot=title|play|twist|win. Each one stages a real
// game state (the same world, the same props, the same HUD) and returns the camera to shoot it
// from, so the pictures are of the game rather than of a mock-up.

import { STONE, AIR } from './blocks.js';
import { GRAVITY_UP } from './gravity.js';
import { anglesToward } from './player.js';
import { spawnBlockChips, spawnRing, spawnSparkle } from './particles.js';
import { PROP_POD, PROP_SPROUT, openGate } from './world.js';

/** A camera at `position` looking at `target`, with an optional vertical field of view. */
export function cameraLookingAt(position, target, fov = 1.15) {
  const angles = anglesToward(position, target);
  return { position, yaw: angles.yaw, pitch: angles.pitch, fov };
}

/** A slow, wide drift around the spawn island, used behind the title screen. */
export function titleCamera(time) {
  const angle = 2.42 + Math.sin(time * 0.07) * 0.14;
  const position = [30 + Math.cos(angle) * 44, 38 + Math.sin(time * 0.05) * 1.4, 30 + Math.sin(angle) * 44];
  return cameraLookingAt(position, [33, 33, 29], 1.02);
}

const STAGED_INVENTORY = { turf: 9, stone: 21, wood: 4, leaf: 3, sand: 7, crystal: 2, seed: 1 };

/**
 * Set the game to the named scene and return { camera, highlight } for the renderer. Unknown names
 * fall back to the title.
 */
export function stageShot(name, game) {
  const { world, player, gravity, particles } = game;
  game.mode = 'play';
  game.crystals = 0;
  game.time = 0;
  game.inventory = { ...STAGED_INVENTORY };
  game.selected = 1;
  game.failLine = '';
  game.stagedObjective = '';

  if (name === 'play') {
    // Standing back on the near span of the broken bridge: the gap ahead, three freshly placed
    // stones reaching into it, the grove and its pedestal shard beyond.
    world.set(46, 23, 31, STONE);
    world.set(47, 23, 31, STONE);
    world.set(48, 23, 31, STONE);
    world.set(49, 23, 31, STONE);
    player.x = 40.5;
    player.y = 24;
    player.z = 31.4;
    const eye = [player.x, player.y + 1.5, player.z];
    player.yaw = anglesToward(eye, [50.5, 23.8, 31.0]).yaw;
    player.pitch = -0.16;
    game.inventory.stone = 21;
    game.selected = 1;
    game.stagedObjective = 'Bridge repair: left click mines, right click places.';
    spawnBlockChips(particles, 'stone', 48, 23, 31, 26);
    spawnRing(particles, 'stone', 48, 24, 31, 14);
    game.time = 96;
    game.flags.crossed = false;
    game.crystals = 1;
    const bridgeCamera = cameraLookingAt([41, 32, 45], [49, 24, 31], 1.3);
    return { camera: bridgeCamera, highlight: { x: 49, y: 23, z: 31 } };
  }

  if (name === 'twist') {
    // Above the near rim: a sprouting gravity seed on the turf in the foreground, a grown pod
    // beside it, the broken bridge and gate ahead, and the inverted island hanging overhead.
    gravity.dir = GRAVITY_UP;
    gravity.flips = 1;
    gravity.flash = 0;
    game.crystals = 2;
    game.inventory.seed = 2;
    game.selected = 6;
    world.props.push({ kind: PROP_SPROUT, x: 44.5, y: 24, z: 31.5, phase: 1.1, t: 0.62 });
    world.props.push({ kind: PROP_POD, x: 42.5, y: 24, z: 30.5, phase: 0.3, t: 0 });
    world.props.push({ kind: PROP_POD, x: 37.5, y: 24, z: 41.5, phase: 2.4, t: 0 });
    player.x = 49.5;
    player.y = 36.3;
    player.z = 28.5;
    player.yaw = -1.9;
    player.pitch = 0.2;
    game.time = 214;
    game.stagedObjective = 'Gravity seed planted — the world is turning over.';
    spawnSparkle(particles, 44.5, 25.6, 31.5, 30, 0.6);
    spawnSparkle(particles, 44.5, 36.8, 32.5, 16, 0.4);
    const camera = cameraLookingAt([37, 32.5, 50], [47, 32, 31], 1.5);
    return { camera, highlight: null };
  }


  if (name === 'win') {
    // Before the open gate: the arch at x = 74, its seal dissolved, three shards held.
    game.crystals = 3;
    openGate(world);
    gravity.flips = 2;
    game.inventory.seed = 1;
    game.time = 227;
    player.x = 80;
    player.y = 24;
    player.z = 40;
    const eye = [player.x, player.y + 1.5, player.z];
    const angles = anglesToward(eye, [64.0, 27.0, 34.0]);
    player.yaw = angles.yaw;
    player.pitch = angles.pitch;
    game.mode = 'won';
    game.stagedObjective = 'Three shards held — the gate is open.';
    spawnSparkle(particles, 72.5, 25.5, 30.5, 30, 1.6);
    return { camera: { position: eye, yaw: player.yaw, pitch: player.pitch, fov: 1.4 }, highlight: null };
  }

  game.mode = 'title';
  return { camera: titleCamera(0.5), highlight: null };
}
