// blocks.js — one table of what a block is: its name, its colours, whether it is solid and
// whether the player may mine it. Six minable blocks and the gravity seed make the seven
// hotbar items; the gate's frame and seal are world structure, not things you can hold.

export const AIR = 0;
export const TURF = 1;
export const STONE = 2;
export const WOOD = 3;
export const LEAF = 4;
export const SAND = 5;
export const CRYSTAL = 6;
export const GATE = 7;
export const SEAL = 8;

/** "#rrggbb" as linear-ish floats the shader can take straight ("sRGB stored, used as moulding"). */
function tint(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/** Index is the voxel id, so a byte in the world array answers every question about a block. */
export const BLOCKS = [
  { id: AIR, key: 'air', name: 'Air', solid: false, mine: false, color: tint(0x000000), top: tint(0x000000), glow: 0 },
  { id: TURF, key: 'turf', name: 'Turf', solid: true, mine: true, color: tint(0x6b4a2c), top: tint(0x5f9e46), bottom: tint(0x4f8a3d), glow: 0 },
  { id: STONE, key: 'stone', name: 'Stone', solid: true, mine: true, color: tint(0x8a9099), top: tint(0x9aa1aa), glow: 0 },
  { id: WOOD, key: 'wood', name: 'Wood', solid: true, mine: true, color: tint(0x7d5a33), top: tint(0xb08a52), glow: 0 },
  { id: LEAF, key: 'leaf', name: 'Leaf', solid: true, mine: true, color: tint(0x3d7a3b), top: tint(0x4d9147), glow: 0 },
  { id: SAND, key: 'sand', name: 'Sand', solid: true, mine: true, color: tint(0xd6c489), top: tint(0xe6d49a), glow: 0 },
  { id: CRYSTAL, key: 'crystal', name: 'Crystal', solid: true, mine: true, color: tint(0x5fd0dd), top: tint(0x8ae8f0), glow: 0.25 },
  { id: GATE, key: 'gate', name: 'Gate Frame', solid: true, mine: false, color: tint(0xd9a24a), top: tint(0xf0c070), glow: 0.45 },
  { id: SEAL, key: 'seal', name: 'Gate Seal', solid: true, mine: false, color: tint(0x5fa9c8), top: tint(0x8fd2e8), glow: 0.22 },
];

/** How much of the sky each face lets through — baked into the vertex colours by the mesher. */
export const FACE_LIGHT = { top: 1, bottom: 0.44, north: 0.62, south: 0.74, east: 0.82, west: 0.68 };

/** The seven things a player can select with the number keys or the wheel, in slot order. */
export const HOTBAR = [
  { key: 'turf', label: 'Turf', hint: '1', block: TURF },
  { key: 'stone', label: 'Stone', hint: '2', block: STONE },
  { key: 'wood', label: 'Wood', hint: '3', block: WOOD },
  { key: 'leaf', label: 'Leaf', hint: '4', block: LEAF },
  { key: 'sand', label: 'Sand', hint: '5', block: SAND },
  { key: 'crystal', label: 'Crystal', hint: '6', block: CRYSTAL },
  { key: 'seed', label: 'Seed', hint: '7', block: null },
];

export const SLOT_SEED = HOTBAR.length - 1;

/** The item key a mined block fills the pack with. */
export function itemKeyOf(blockId) {
  const block = BLOCKS[blockId];
  return block && block.mine ? block.key : null;
}

export function isSolid(blockId) {
  return blockId !== AIR && BLOCKS[blockId].solid;
}
