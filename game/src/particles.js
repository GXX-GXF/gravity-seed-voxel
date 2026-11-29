// particles.js — small squares thrown out by mining, placing, flipping, shard pickup and winning.
// Kept deliberately cheap: a flat array of records updated under either gravity and drawn as
// camera-facing quads by the renderer.

const CHIP = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const PALETTE = {
  turf: CHIP(0x7a5731),
  stone: CHIP(0x9aa1aa),
  wood: CHIP(0x8d6538),
  leaf: CHIP(0x4c8f45),
  sand: CHIP(0xdcca92),
  crystal: CHIP(0x8ae8f0),
  seed: CHIP(0xa6f0c8),
  flip: CHIP(0xd08cff),
  gold: CHIP(0xf4cd72),
};

export function createParticles() {
  return { list: [], time: 0 };
}

function push(field, particle) {
  if (field.list.length > 900) field.list.shift();
  field.list.push(particle);
}

/** A burst of chips in a block's colour, thrown from the centre of a cell. */
export function spawnBlockChips(field, key, x, y, z, count = 16) {
  const color = PALETTE[key] ?? PALETTE.stone;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.2 + Math.random() * 2.6;
    push(field, {
      x: x + 0.5 + (Math.random() - 0.5) * 0.7,
      y: y + 0.2 + Math.random() * 0.7,
      z: z + 0.5 + (Math.random() - 0.5) * 0.7,
      vx: Math.cos(angle) * speed,
      vy: 1.4 + Math.random() * 2.4,
      vz: Math.sin(angle) * speed,
      life: 0.55 + Math.random() * 0.5,
      maxLife: 0.9,
      size: 0.07 + Math.random() * 0.07,
      color,
      gravity: 1,
      drag: 1.6,
    });
  }
}

/** A soft ring of light: used when a block is placed and when a seed is planted. */
export function spawnRing(field, key, x, y, z, count = 22, lift = 0.4) {
  const color = PALETTE[key] ?? PALETTE.crystal;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const speed = 1.8 + Math.random() * 0.9;
    push(field, {
      x: x + 0.5,
      y: y + 0.5,
      z: z + 0.5,
      vx: Math.cos(angle) * speed,
      vy: lift + Math.random() * 0.5,
      vz: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.2,
      maxLife: 0.65,
      size: 0.05 + Math.random() * 0.04,
      color,
      gravity: 0.3,
      drag: 3,
    });
  }
}

/** The shock of a flip: a wide spray of violet sparks, thrown from the whole body. */
export function spawnFlipBurst(field, x, y, z, dir) {
  for (let i = 0; i < 54; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.4 + Math.random() * 4.2;
    push(field, {
      x: x + (Math.random() - 0.5) * 0.9,
      y: y + 0.4 + Math.random() * 1.2,
      z: z + (Math.random() - 0.5) * 0.9,
      vx: Math.cos(angle) * speed,
      vy: (Math.random() - 0.5) * 4 - dir * 1.6,
      vz: Math.sin(angle) * speed,
      life: 0.7 + Math.random() * 0.6,
      maxLife: 1.2,
      size: 0.05 + Math.random() * 0.06,
      color: Math.random() < 0.55 ? PALETTE.flip : PALETTE.seed,
      gravity: 0,
      drag: 1.1,
    });
  }
}

/** Golden motes for a shard, a wide slow shower for the win. */
export function spawnSparkle(field, x, y, z, count = 30, spread = 0.8) {
  for (let i = 0; i < count; i += 1) {
    push(field, {
      x: x + (Math.random() - 0.5) * spread,
      y: y + (Math.random() - 0.5) * spread,
      z: z + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 1.6,
      vy: 0.6 + Math.random() * 2.2,
      vz: (Math.random() - 0.5) * 1.6,
      life: 0.8 + Math.random() * 0.9,
      maxLife: 1.6,
      size: 0.05 + Math.random() * 0.05,
      color: Math.random() < 0.4 ? PALETTE.crystal : PALETTE.gold,
      gravity: 0.2,
      drag: 1.4,
    });
  }
}

/** Step every particle; `gravityDir` decides which way chips settle. */
export function updateParticles(field, dt, gravityDir) {
  field.time += dt;
  const kept = [];
  for (const p of field.list) {
    p.life -= dt;
    if (p.life <= 0) continue;
    const drag = Math.max(0, 1 - p.drag * dt);
    p.vx *= drag;
    p.vz *= drag;
    p.vy -= gravityDir * 14 * p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    kept.push(p);
  }
  field.list = kept;
}
