// main.js — boot, the fixed-step loop and the rules that tie the modules together: what a click
// does, when a seed flips gravity, when a shard is picked up, when the gate opens and when the run
// is won or lost. ?shot=title|play|twist|win stages a screenshot and sets window.__shotReady.

import { AIR, HOTBAR, itemKeyOf } from './blocks.js';
import { createAudio } from './audio.js';
import { GRAVITY_DOWN, GRAVITY_UP, createGravity, gravityName, plantSeed, updateGravity } from './gravity.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { PROP_CRYSTAL, PROP_PLANT, PROP_POD, createWorld, chunkKeyOf, openGate } from './world.js';
import { buildChunkMesh, chunkCoordinates } from './mesher.js';
import { createParticles, spawnBlockChips, spawnFlipBurst, spawnRing, spawnSparkle, updateParticles } from './particles.js';
import { aimAt, bodyCenter, createPlayer, eyePosition, placementCell, updatePlayer } from './player.js';
import { createRenderer } from './renderer.js';
import { stageShot, titleCamera } from './shots.js';

const DEFAULT_SEED = 20261129;
const STEP = 1 / 60;
const MAX_FRAME = 0.12;
const SHARD_PICKUP_RANGE = 1.55;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const worldSeed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

const canvas = document.getElementById('scene');
const renderer = createRenderer(canvas);
const hud = createHud();
const audio = createAudio();
const input = createInput(canvas);

function createGame(seed) {
  const world = createWorld(seed);
  return {
    seed,
    world,
    player: createPlayer(world.spawn),
    gravity: createGravity(),
    particles: createParticles(),
    mode: 'title',
    time: 0,
    elapsed: 0,
    crystals: 0,
    selected: 0,
    inventory: { turf: 0, stone: 0, wood: 0, leaf: 0, sand: 0, crystal: 0, seed: 0 },
    flags: { crossed: false, harvested: false, gateOpen: false },
    failLine: '',
    stagedObjective: '',
  };
}

let game = createGame(worldSeed);

/** Re-mesh every chunk of the current world (first load and every restart). */
function buildAllChunks() {
  for (const [cx, cy, cz] of chunkCoordinates()) {
    renderer.setChunkMesh(chunkKeyOf(cx, cy, cz), buildChunkMesh(game.world, cx, cy, cz));
  }
  game.world.dirty.clear();
}

/** Re-mesh only the chunks an edit touched. */
function flushDirtyChunks() {
  for (const key of game.world.dirty) {
    const [cx, cy, cz] = key.split(',').map(Number);
    renderer.setChunkMesh(key, buildChunkMesh(game.world, cx, cy, cz));
  }
  game.world.dirty.clear();
}

// ---- rules ----

/** Left click: harvest a plant if one is under the crosshair, otherwise mine the block. */
function mineAtCrosshair() {
  const { world, player, gravity, particles, inventory } = game;
  const aim = aimAt(world, player, gravity.dir);
  if (aim.prop) {
    harvestProp(aim.prop);
    return;
  }
  if (!aim.voxel) return;
  const { x, y, z, block } = aim.voxel;
  const key = itemKeyOf(block);
  if (!key) return;
  world.set(x, y, z, AIR);
  inventory[key] += 1;
  player.swing = 1;
  spawnBlockChips(particles, key, x, y, z, 15);
  audio.mine(key);
  pruneFloatingProps();
}

/** A seed plant or a grown pod gives up one gravity seed. */
function harvestProp(prop) {
  if (prop.dead) return;
  prop.dead = true;
  game.inventory.seed += 1;
  game.flags.harvested = true;
  audio.harvest();
  spawnSparkle(game.particles, prop.x, prop.y + 0.5, prop.z, 16, 0.5);
  hud.toast('Gravity seed harvested — slot 7 plants it.');
}

/** Right click: place the selected item in the cell the crosshair faces. */
function placeAtCrosshair() {
  const { world, player, gravity, particles, inventory } = game;
  const item = HOTBAR[game.selected];
  const aim = aimAt(world, player, gravity.dir);
  const cell = placementCell(world, player, gravity.dir, aim);
  if (!cell) return;

  if (item.key === 'seed') {
    if (inventory.seed <= 0) {
      hud.toast('No seeds left — harvest one in the grove.');
      return;
    }
    // Support is whichever surface gravity presses you to: the floor below, or the ceiling above.
    if (!world.solid(cell.x, cell.y - gravity.dir, cell.z)) {
      hud.toast(gravity.dir > 0 ? 'A seed needs ground under it.' : 'A seed needs the island above it.');
      return;
    }
    inventory.seed -= 1;
    plantSeed(world, cell, gravity);
    spawnRing(particles, 'seed', cell.x, cell.y, cell.z, 20);
    audio.place();
    hud.toast('The seed is taking root…');
    return;
  }

  if (inventory[item.key] <= 0) {
    hud.toast(`No ${item.label.toLowerCase()} in the pack — mine some.`);
    return;
  }
  inventory[item.key] -= 1;
  world.set(cell.x, cell.y, cell.z, item.block);
  spawnRing(particles, item.key, cell.x, cell.y, cell.z, 14);
  player.swing = 1;
  audio.place();
  pruneFloatingProps();
}

/** A plant whose ground has been mined away falls with the dirt; drop those props. */
function pruneFloatingProps() {
  for (const prop of game.world.props) {
    if (prop.dead || prop.kind === PROP_CRYSTAL) continue;
    if (prop.kind !== PROP_PLANT && prop.kind !== PROP_POD && prop.kind !== PROP_SPROUT) continue;
    if (!game.world.solid(Math.floor(prop.x), Math.floor(prop.y) - (prop.dir ?? 1), Math.floor(prop.z))) prop.dead = true;
  }
}

/** Walk into a shard to take it; three shards dissolve the gate seal. */
function collectShards() {
  const { world, particles } = game;
  if (game.crystals >= 3) return;
  const center = bodyCenter(game.player);
  for (const prop of world.props) {
    if (prop.dead || prop.kind !== PROP_CRYSTAL) continue;
    const distance = Math.hypot(prop.x - center[0], prop.y - center[1], prop.z - center[2]);
    if (distance > SHARD_PICKUP_RANGE) continue;
    prop.dead = true;
    game.crystals += 1;
    audio.shard();
    spawnSparkle(particles, prop.x, prop.y, prop.z, 34, 0.7);
    hud.toast(`Shard ${game.crystals} of 3`);
    if (game.crystals === 3) {
      openGate(world);
      game.flags.gateOpen = true;
      audio.gate();
      hud.toast('All three shards — the gate is open.');
    }
  }
}

/** Crossing the arch with the seal gone ends the run. */
function checkGate() {
  if (game.mode !== 'play') return;
  const gate = game.world.gate;
  if (!gate.open) return;
  const player = game.player;
  if (player.x > gate.x + 0.35 && player.z > gate.z0 - 0.6 && player.z < gate.z1 + 1.7 && player.y > 23 && player.y < gate.y1) {
    winRun();
  }
}

/** The void: falling below the islands, or drifting up past the inverted one. */
function checkVoid() {
  if (game.mode !== 'play') return;
  const { y } = game.player;
  if (y < -6) loseRun('The void took you under the islands. Mine a block, leap, and try again.');
  else if (y > 58) loseRun('You drifted up past the inverted island into open sky.');
}

function winRun() {
  game.mode = 'won';
  audio.win();
  spawnSparkle(game.particles, game.player.x, game.player.y + 1, game.player.z, 60, 2.2);
  if (document.exitPointerLock) document.exitPointerLock();
}

function loseRun(line) {
  game.mode = 'lost';
  game.failLine = line;
  audio.fall();
  if (document.exitPointerLock) document.exitPointerLock();
}

function afterFlip() {
  const { player, gravity, particles } = game;
  audio.flip(gravity.dir === GRAVITY_UP);
  spawnFlipBurst(particles, player.x, player.y, player.z, gravity.dir);
  player.vy = 0;
  player.onGround = false;
  hud.toast(gravity.dir === GRAVITY_UP ? 'Gravity turns over — you fall up.' : 'Gravity settles — you fall down.');
}

// ---- loop ----

function startRun() {
  audio.unlock();
  game.mode = 'play';
  game.time = 0;
  game.flags.crossed = false;
  input.clear();
  input.requestLock();
  hud.toast('Mine the bridge gap to the east and build across.');
}

function restartRun() {
  game = createGame(worldSeed);
  buildAllChunks();
  game.mode = 'play';
  input.clear();
  input.requestLock();
}

/** The one-line objective, kept true to what the player has actually done. */
function objectiveFor(state) {
  if (state.stagedObjective) return state.stagedObjective;
  if (state.mode === 'won') return 'The gate let you through.';
  if (state.crystals >= 3) return 'All three shards held — walk through the gold arch to the east.';
  if (!state.flags.crossed) return 'Build across the broken bridge to the east (left click mines, right click places).';
  if (!state.flags.harvested && state.inventory.seed === 0) return 'Harvest a glowing gravity seed in the grove.';
  if (state.crystals === 0) return 'The first shard sits on the mesa south-west of spawn.';
  if (state.crystals === 1) return 'The second shard waits on the wooden pedestal past the bridge.';
  return 'Plant a seed (slot 7) and fall up to the shard under the inverted island.';
}

function hudView() {
  return {
    mode: game.mode,
    crystals: game.crystals,
    gravity: gravityName(game.gravity.dir),
    inventory: game.inventory,
    selected: game.selected,
    objective: objectiveFor(game),
    winTime: game.time,
    flips: game.gravity.flips,
    flash: game.gravity.flash,
    failLine: game.failLine,
  };
}

/** The eye, plus a little walking bob, so the camera feels carried rather than tracked. */
function playerCamera() {
  const { player, gravity } = game;
  const position = eyePosition(player, gravity.dir);
  if (player.onGround) position[1] += Math.sin(player.bob * 2.1) * 0.028;
  return { position, yaw: player.yaw, pitch: player.pitch, fov: 1.16 };
}

function updatePlay(dt) {
  const { world, player, gravity } = game;
  const look = input.takeLook();
  player.yaw += look.yaw;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch + look.pitch));
  game.selected = input.selectedSlot();
  input.takeSlotChange();

  const clicks = input.takeClicks();
  const controls = { ...input.movement(), jump: input.jumpHeld() };
  updatePlayer(player, world, gravity.dir, controls, dt);

  if (clicks.mine) mineAtCrosshair();
  if (clicks.place) placeAtCrosshair();

  if (updateGravity(world, gravity, dt) > 0) afterFlip();
  updateParticles(game.particles, dt, gravity.dir);
  pruneFloatingProps();
  collectShards();
  if (player.x > 44) game.flags.crossed = true;
  checkGate();
  checkVoid();
  game.time += dt;
}

function render(shotCamera, shotHighlight) {
  const camera = shotCamera ?? (game.mode === 'title' ? titleCamera(game.elapsed) : playerCamera());
  let highlight = shotHighlight ?? null;
  if (!shotCamera && game.mode === 'play') {
    const aim = aimAt(game.world, game.player, game.gravity.dir);
    if (aim.voxel) highlight = { x: aim.voxel.x, y: aim.voxel.y, z: aim.voxel.z };
  }
  renderer.draw({
    camera,
    props: game.world.props,
    particles: game.particles,
    time: game.elapsed,
    highlight,
  });
}

function handleMenuInput() {
  if (input.takeConfirm()) {
    if (game.mode === 'title') startRun();
    else if (game.mode === 'won' || game.mode === 'lost') restartRun();
  }
  if (input.takeRestart() && (game.mode === 'play' || game.mode === 'won' || game.mode === 'lost')) restartRun();
}

let lastFrame = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const delta = Math.min(MAX_FRAME, (now - lastFrame) / 1000);
  lastFrame = now;
  game.elapsed += delta;

  if (shotName) {
    render(staged.camera, staged.highlight);
    hud.update(hudView());
    return;
  }

  handleMenuInput();
  if (game.mode === 'play') {
    accumulator = Math.min(accumulator + delta, MAX_FRAME);
    let steps = 0;
    while (accumulator >= STEP && steps < 8) {
      updatePlay(STEP);
      accumulator -= STEP;
      steps += 1;
    }
  } else {
    accumulator = 0;
    updateParticles(game.particles, delta, game.gravity.dir);
    game.gravity.flash = Math.max(0, game.gravity.flash - delta * 1.8);
    input.takeLook();
    input.takeClicks();
  }

  flushDirtyChunks();
  render();
  hud.update(hudView());
}

// ---- boot ----

document.getElementById('start').addEventListener('click', startRun);
document.getElementById('retry').addEventListener('click', restartRun);
document.getElementById('again').addEventListener('click', restartRun);
window.addEventListener('resize', () => renderer.resize(window.innerWidth, window.innerHeight));

renderer.resize(window.innerWidth, window.innerHeight);
buildAllChunks();

const staged = shotName ? stageShot(shotName, game) : { camera: null, highlight: null };
flushDirtyChunks();
hud.update(hudView());

if (shotName) {
  // Two painted frames: the first settles the HUD layout, the second is the picture.
  requestAnimationFrame(() => {
    render(staged.camera, staged.highlight);
    requestAnimationFrame(() => {
      render(staged.camera, staged.highlight);
      window.__shotReady = true;
    });
  });
} else {
  requestAnimationFrame(frame);
}
