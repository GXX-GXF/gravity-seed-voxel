// physics.js — the player's body against the voxels: an axis-by-axis sweep with a little air
// tolerance, a support test that works whichever way gravity points, and the DDA ray the player
// aims with. Nothing here knows about mining, gravity seeds or screens.

import { AIR, isSolid } from './blocks.js';

/** The player's box, in blocks: a 0.64 wide column 1.7 tall, eye just under the head. */
export const BODY = { radius: 0.32, height: 1.7, eye: 1.5 };

const EPS = 0.001;

/** Inclusive voxel range covered by a world-space span. */
function span(min, max) {
  return [Math.floor(min + EPS), Math.ceil(max - EPS) - 1];
}

/** True when any solid voxel touches the box from (x-r, y, z-r) to (x+r, y+h, z+r). */
export function boxBlocked(world, x, y, z) {
  const [x0, x1] = span(x - BODY.radius, x + BODY.radius);
  const [y0, y1] = span(y, y + BODY.height);
  const [z0, z1] = span(z - BODY.radius, z + BODY.radius);
  for (let bx = x0; bx <= x1; bx += 1) {
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) if (isSolid(world.get(bx, by, bz))) return true;
    }
  }
  return false;
}

/** Slide the body one axis at a time, clamping it against the first block it meets. */
function moveAxis(world, body, delta, axis) {
  if (delta === 0) return false;
  body[axis] += delta;
  const [x0, x1] = span(body.x - BODY.radius, body.x + BODY.radius);
  const [y0, y1] = span(body.y, body.y + BODY.height);
  const [z0, z1] = span(body.z - BODY.radius, body.z + BODY.radius);
  let blocked = false;
  for (let bx = x0; bx <= x1; bx += 1) {
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) {
        if (!isSolid(world.get(bx, by, bz))) continue;
        blocked = true;
        if (axis === 'x') {
          body.x = delta > 0
            ? Math.min(body.x, bx - BODY.radius - EPS)
            : Math.max(body.x, bx + 1 + BODY.radius + EPS);
        } else if (axis === 'y') {
          body.y = delta > 0
            ? Math.min(body.y, by - BODY.height - EPS)
            : Math.max(body.y, by + 1 + EPS);
        } else {
          body.z = delta > 0
            ? Math.min(body.z, bz - BODY.radius - EPS)
            : Math.max(body.z, bz + 1 + BODY.radius + EPS);
        }
      }
    }
  }
  return blocked;
}

/**
 * Move a body by (dx, dy, dz) through the voxels. Horizontal axes settle before the vertical one,
 * so landing and bumping the head are told apart. Returns which axes were stopped.
 */
export function moveBody(world, body, dx, dy, dz) {
  const hitX = moveAxis(world, body, dx, 'x');
  const hitZ = moveAxis(world, body, dz, 'z');
  const hitY = moveAxis(world, body, dy, 'y');
  return { hitX, hitY, hitZ };
}

/** Is there ground under the body in the direction gravity pulls (dir = +1 down, -1 up)? */
export function hasSupport(world, body, gravityDir) {
  // The contact face: the soles just below the feet when gravity pulls down, the head just above
  // the crown when it pulls up. The body occupies [y, y + height] whichever way it is turned.
  const probe = gravityDir > 0 ? body.y - 0.02 : body.y + BODY.height + 0.02;
  const [x0, x1] = span(body.x - BODY.radius + 0.02, body.x + BODY.radius - 0.02);
  const [z0, z1] = span(body.z - BODY.radius + 0.02, body.z + BODY.radius - 0.02);
  const by = Math.floor(probe);
  for (let bx = x0; bx <= x1; bx += 1) {
    for (let bz = z0; bz <= z1; bz += 1) if (isSolid(world.get(bx, by, bz))) return true;
  }
  return false;
}

/** The usual voxel walk: step to the next grid plane, note which face was crossed. */
export function raycastVoxel(world, origin, direction, maxDistance) {
  let x = Math.floor(origin[0]);
  let y = Math.floor(origin[1]);
  let z = Math.floor(origin[2]);
  const stepX = direction[0] > 0 ? 1 : -1;
  const stepY = direction[1] > 0 ? 1 : -1;
  const stepZ = direction[2] > 0 ? 1 : -1;
  const deltaX = Math.abs(1 / direction[0]);
  const deltaY = Math.abs(1 / direction[1]);
  const deltaZ = Math.abs(1 / direction[2]);
  let maxX = direction[0] === 0 ? Infinity : ((stepX > 0 ? x + 1 - origin[0] : origin[0] - x) / Math.abs(direction[0]));
  let maxY = direction[1] === 0 ? Infinity : ((stepY > 0 ? y + 1 - origin[1] : origin[1] - y) / Math.abs(direction[1]));
  let maxZ = direction[2] === 0 ? Infinity : ((stepZ > 0 ? z + 1 - origin[2] : origin[2] - z) / Math.abs(direction[2]));
  let face = [0, 0, 0];
  let distance = 0;

  while (distance <= maxDistance) {
    const block = world.get(x, y, z);
    if (block !== AIR && isSolid(block)) return { x, y, z, block, face, distance };
    if (maxX <= maxY && maxX <= maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      face = [-stepX, 0, 0];
    } else if (maxY <= maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      face = [0, -stepY, 0];
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      face = [0, 0, -stepZ];
    }
  }
  return null;
}

/** Ray against a centred box (props have no voxels): returns the distance, or Infinity. */
export function rayHitsBox(origin, direction, center, halfSize) {
  let near = -Infinity;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis += 1) {
    const min = center[axis] - halfSize;
    const max = center[axis] + halfSize;
    if (Math.abs(direction[axis]) < 1e-6) {
      if (origin[axis] < min || origin[axis] > max) return Infinity;
      continue;
    }
    const t1 = (min - origin[axis]) / direction[axis];
    const t2 = (max - origin[axis]) / direction[axis];
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
    if (near > far) return Infinity;
  }
  return near >= 0 ? near : Infinity;
}
