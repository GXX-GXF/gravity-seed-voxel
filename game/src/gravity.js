// gravity.js — the twist itself. Gravity has a direction, +1 pulling down and -1 pulling up, and
// the only thing that changes it is a gravity seed: planted in a cell, it sprouts for a moment,
// then turns the world over and leaves a pod behind you can harvest again.

import { PROP_POD, PROP_SPROUT } from './world.js';

export const GRAVITY_DOWN = 1;
export const GRAVITY_UP = -1;
export const GROW_SECONDS = 0.9;

export function createGravity() {
  return { dir: GRAVITY_DOWN, flips: 0, flash: 0, sprouts: 0 };
}

export function gravityName(dir) {
  return dir === GRAVITY_DOWN ? 'Down' : 'Up';
}

/** Plant a seed in a cell: a sprout prop that will flip gravity when it finishes growing. */
export function plantSeed(world, cell, gravity) {
  const sprout = {
    kind: PROP_SPROUT,
    x: cell.x + 0.5,
    y: cell.y,
    z: cell.z + 0.5,
    t: 0,
    phase: gravity.flips * 1.7,
    // Which way it grows: a seed planted on the ceiling of the inverted island hangs downward.
    dir: gravity.dir,
  };
  world.props.push(sprout);
  gravity.sprouts += 1;
  return sprout;
}

/**
 * Grow every sprout in the world. Each one that matures flips gravity once and becomes a pod.
 * Returns how many flips happened this step (0 or 1 in practice).
 */
export function updateGravity(world, gravity, dt) {
  let flips = 0;
  for (const prop of world.props) {
    if (prop.dead || prop.kind !== PROP_SPROUT) continue;
    prop.t += dt;
    if (prop.t < GROW_SECONDS) continue;
    prop.kind = PROP_POD;
    prop.t = 0;
    gravity.dir = -gravity.dir;
    gravity.flips += 1;
    gravity.flash = 1;
    flips += 1;
  }
  gravity.flash = Math.max(0, gravity.flash - dt * 1.8);
  return flips;
}
