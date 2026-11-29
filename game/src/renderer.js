// renderer.js — the whole voxel renderer: a WebGL context, a sky with a sun in it, one draw per
// chunk mesh, props (seed plants, sprouts, pods, the three shards) built as triangles each frame,
// particles as camera-facing quads, and the outline on the block under the crosshair.

import { BLOCKS } from './blocks.js';

const SKY_TOP = [0.20, 0.42, 0.70];
const SKY_HORIZON = [0.78, 0.86, 0.92];
const FOG_COLOR = [0.76, 0.84, 0.90];
const FOG_NEAR = 42;
const FOG_FAR = 118;
const SUN_DIR = (() => {
  const v = [0.45, 0.72, 0.32];
  const length = Math.hypot(...v);
  return v.map((n) => n / length);
})();

const PROP_COLORS = {
  stemLow: [0.22, 0.55, 0.34],
  stemHigh: [0.55, 0.96, 0.65],
  pod: [0.52, 0.94, 0.72],
  podRim: [0.82, 1.0, 0.9],
  shardDeep: [0.22, 0.62, 0.86],
  shardCore: [0.56, 0.95, 1.0],
  shardTip: [1.0, 0.92, 0.6],
  highlight: [1.0, 0.97, 0.8],
};

const WORLD_VERTEX = `
attribute vec3 aPosition;
attribute vec3 aColor;
uniform mat4 uProjection;
uniform mat4 uView;
uniform vec2 uFog;
varying vec3 vColor;
varying float vFog;
void main() {
  vec4 eye = uView * vec4(aPosition, 1.0);
  gl_Position = uProjection * eye;
  vColor = aColor;
  vFog = smoothstep(uFog.x, uFog.y, length(eye.xyz));
}`;

const WORLD_FRAGMENT = `
precision mediump float;
uniform vec3 uFogColor;
varying vec3 vColor;
varying float vFog;
void main() {
  gl_FragColor = vec4(mix(vColor, uFogColor, vFog * 0.92), 1.0);
}`;

const SKY_VERTEX = `
attribute vec2 aPosition;
varying vec2 vNdc;
void main() {
  vNdc = aPosition;
  gl_Position = vec4(aPosition, 0.999, 1.0);
}`;

const SKY_FRAGMENT = `
precision highp float;
uniform mat4 uInverseViewProjection;
uniform vec3 uCamera;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSun;
varying vec2 vNdc;
void main() {
  vec4 near = uInverseViewProjection * vec4(vNdc, -1.0, 1.0);
  vec4 far = uInverseViewProjection * vec4(vNdc, 1.0, 1.0);
  vec3 ray = normalize(far.xyz / far.w - near.xyz / near.w);
  float height = clamp(ray.y * 1.15 + 0.14, 0.0, 1.0);
  vec3 color = mix(uHorizon, uTop, pow(height, 0.62));
  float sun = pow(max(dot(ray, uSun), 0.0), 260.0);
  color += vec3(1.0, 0.95, 0.82) * sun * 1.1;
  float haze = pow(max(dot(ray, uSun), 0.0), 7.0) * 0.16;
  color += vec3(1.0, 0.9, 0.72) * haze;
  gl_FragColor = vec4(color, 1.0);
}`;

// ---- mat4, column-major like WebGL expects ----

function perspective(out, fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function lookAt(out, eye, target, up) {
  const zx = eye[0] - target[0];
  const zy = eye[1] - target[1];
  const zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / len, zy / len, zz / len];
  const x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
  len = Math.hypot(x[0], x[1], x[2]) || 1;
  x[0] /= len;
  x[1] /= len;
  x[2] /= len;
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

function multiply(out, a, b) {
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return out;
}

function invert(out, m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return out.fill(0);
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

// ---- shader plumbing ----

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(program)}`);
  return program;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL, so the voxel world cannot be drawn.');

  const worldProgram = createProgram(gl, WORLD_VERTEX, WORLD_FRAGMENT);
  const worldLoc = {
    position: gl.getAttribLocation(worldProgram, 'aPosition'),
    color: gl.getAttribLocation(worldProgram, 'aColor'),
    projection: gl.getUniformLocation(worldProgram, 'uProjection'),
    view: gl.getUniformLocation(worldProgram, 'uView'),
    fog: gl.getUniformLocation(worldProgram, 'uFog'),
    fogColor: gl.getUniformLocation(worldProgram, 'uFogColor'),
  };
  const skyProgram = createProgram(gl, SKY_VERTEX, SKY_FRAGMENT);
  const skyLoc = {
    position: gl.getAttribLocation(skyProgram, 'aPosition'),
    inverse: gl.getUniformLocation(skyProgram, 'uInverseViewProjection'),
    camera: gl.getUniformLocation(skyProgram, 'uCamera'),
    top: gl.getUniformLocation(skyProgram, 'uTop'),
    horizon: gl.getUniformLocation(skyProgram, 'uHorizon'),
    sun: gl.getUniformLocation(skyProgram, 'uSun'),
  };

  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const buffers = {
    propsPosition: gl.createBuffer(),
    propsColor: gl.createBuffer(),
    particlesPosition: gl.createBuffer(),
    particlesColor: gl.createBuffer(),
    highlightPosition: gl.createBuffer(),
    highlightColor: gl.createBuffer(),
  };

  const projection = new Float32Array(16);
  const view = new Float32Array(16);
  const viewProjection = new Float32Array(16);
  const inverseViewProjection = new Float32Array(16);
  const cameraRight = [0, 0, 0];
  const cameraUp = [0, 0, 0];

  const meshes = new Map();

  function ensureMesh(key) {
    let mesh = meshes.get(key);
    if (!mesh) {
      mesh = {
        position: gl.createBuffer(),
        color: gl.createBuffer(),
        count: 0,
      };
      meshes.set(key, mesh);
    }
    return mesh;
  }

  /** Replace the triangles of one chunk (or clear it) from a mesher result. */
  function setChunkMesh(key, meshData) {
    const mesh = ensureMesh(key);
    mesh.count = meshData.vertexCount;
    if (!meshData.vertexCount) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.position);
    gl.bufferData(gl.ARRAY_BUFFER, meshData.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.color);
    gl.bufferData(gl.ARRAY_BUFFER, meshData.colors, gl.STATIC_DRAW);
  }

  function resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function bindMesh(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.position);
    gl.enableVertexAttribArray(worldLoc.position);
    gl.vertexAttribPointer(worldLoc.position, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.color);
    gl.enableVertexAttribArray(worldLoc.color);
    gl.vertexAttribPointer(worldLoc.color, 3, gl.FLOAT, false, 0, 0);
  }

  function uploadDynamic(positionBuffer, colorBuffer, positions, colors) {
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.DYNAMIC_DRAW);
  }

  // ---- prop geometry: everything here is triangles, built to size for this frame ----

  function addTriangle(positions, colors, a, b, c, ca, cb, cc) {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  }

  function addQuad(positions, colors, a, b, c, d, ca, cb, cc, cd) {
    addTriangle(positions, colors, a, b, c, ca, cb, cc);
    addTriangle(positions, colors, a, c, d, ca, cc, cd);
  }

  function addBox(positions, colors, cx, cy, cz, half, color, topColor) {
    const x0 = cx - half, x1 = cx + half;
    const y0 = cy - half, y1 = cy + half;
    const z0 = cz - half, z1 = cz + half;
    const top = topColor ?? color;
    // top
    addQuad(positions, colors, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], top, top, top, top);
    // bottom
    addQuad(positions, colors, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, color, color, color);
    // sides
    addQuad(positions, colors, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], color, color, top, color);
    addQuad(positions, colors, [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], color, color, top, color);
    addQuad(positions, colors, [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], color, color, top, color);
    addQuad(positions, colors, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], color, color, top, color);
  }

  /**
   * A seed plant: two crossed blades of green with a bright seed case at the tip, swaying gently.
   * `prop.dir` decides whether it grows up from the floor or hangs down from the ceiling.
   */
  function addSeedPlant(positions, colors, prop, time, scale, tipColor) {
    const up = prop.dir ?? 1;
    const sway = Math.sin(time * 1.5 + prop.phase) * 0.09 * scale;
    const base = [prop.x, prop.y + (up > 0 ? 0.02 : 0.98), prop.z];
    const top = [prop.x + sway, base[1] + up * 0.78 * scale, prop.z + sway * 0.7];
    const widths = [0.19 * scale, 0.13 * scale];
    for (let blade = 0; blade < 2; blade += 1) {
      const angle = blade * Math.PI * 0.5;
      const dx = Math.cos(angle) * widths[blade];
      const dz = Math.sin(angle) * widths[blade];
      addQuad(positions, colors,
        [base[0] - dx, base[1], base[2] - dz],
        [base[0] + dx, base[1], base[2] + dz],
        [top[0] + dx * 0.4, top[1], top[2] + dz * 0.4],
        [top[0] - dx * 0.4, top[1], top[2] - dz * 0.4],
        PROP_COLORS.stemLow, PROP_COLORS.stemLow, tipColor, tipColor);
    }
    addBox(positions, colors, top[0], top[1] + up * 0.05, top[2], 0.075 * scale, tipColor, PROP_COLORS.podRim);
  }

  /** A shard: a spinning octahedron, cyan at the base warming to gold at its point. */
  function addShard(positions, colors, prop, time) {
    const spin = time * 1.1 + prop.phase;
    const bob = Math.sin(time * 1.8 + prop.phase) * 0.11;
    const cy = prop.y + bob;
    const size = 0.34;
    const tip = [prop.x, cy + size * 1.25, prop.z];
    const foot = [prop.x, cy - size * 1.15, prop.z];
    const ring = [];
    for (let i = 0; i < 4; i += 1) {
      const angle = spin + (i / 4) * Math.PI * 2;
      ring.push([prop.x + Math.cos(angle) * size, cy, prop.z + Math.sin(angle) * size]);
    }
    for (let i = 0; i < 4; i += 1) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      addTriangle(positions, colors, tip, a, b, PROP_COLORS.shardTip, PROP_COLORS.shardCore, PROP_COLORS.shardCore);
      addTriangle(positions, colors, foot, b, a, PROP_COLORS.shardDeep, PROP_COLORS.shardDeep, PROP_COLORS.shardCore);
    }
  }

  function buildProps(props, time) {
    const positions = [];
    const colors = [];
    for (const prop of props) {
      if (prop.dead) continue;
      if (prop.kind === 'plant') {
        addSeedPlant(positions, colors, prop, time, 1, PROP_COLORS.stemHigh);
      } else if (prop.kind === 'sprout') {
        const growth = 0.18 + Math.min(1, prop.t / 0.9) * 0.62;
        addSeedPlant(positions, colors, prop, time, growth, [0.85, 1.0, 0.9]);
      } else if (prop.kind === 'pod') {
        addSeedPlant(positions, colors, prop, time, 0.85, PROP_COLORS.pod);
      } else if (prop.kind === 'crystal') {
        addShard(positions, colors, prop, time);
      }
    }
    return { positions, colors };
  }

  /** Particles as squares that always face the camera. */
  function buildParticles(field) {
    const positions = [];
    const colors = [];
    for (const p of field.list) {
      const fade = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.75)));
      const color = [
        p.color[0] * (0.55 + 0.45 * fade),
        p.color[1] * (0.55 + 0.45 * fade),
        p.color[2] * (0.55 + 0.45 * fade),
      ];
      const right = [cameraRight[0] * p.size, cameraRight[1] * p.size, cameraRight[2] * p.size];
      const up = [cameraUp[0] * p.size, cameraUp[1] * p.size, cameraUp[2] * p.size];
      const c = [p.x, p.y, p.z];
      const p0 = [c[0] - right[0] - up[0], c[1] - right[1] - up[1], c[2] - right[2] - up[2]];
      const p1 = [c[0] + right[0] - up[0], c[1] + right[1] - up[1], c[2] + right[2] - up[2]];
      const p2 = [c[0] + right[0] + up[0], c[1] + right[1] + up[1], c[2] + right[2] + up[2]];
      const p3 = [c[0] - right[0] + up[0], c[1] - right[1] + up[1], c[2] - right[2] + up[2]];
      addQuad(positions, colors, p0, p1, p2, p3, color, color, color, color);
    }
    return { positions, colors };
  }

  function buildHighlight(block) {
    const positions = [];
    const colors = [];
    if (!block) return { positions, colors };
    const e = 0.004;
    const x0 = block.x - e, x1 = block.x + 1 + e;
    const y0 = block.y - e, y1 = block.y + 1 + e;
    const z0 = block.z - e, z1 = block.z + 1 + e;
    const corners = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const color = PROP_COLORS.highlight;
    for (const [a, b] of edges) {
      positions.push(...corners[a], ...corners[b]);
      colors.push(...color, ...color);
    }
    return { positions, colors };
  }

  /** Paint one frame. Everything the frame needs is in `scene`. */
  function draw(scene) {
    const { camera } = scene;
    const aspect = canvas.width / Math.max(1, canvas.height);
    perspective(projection, camera.fov ?? 1.15, aspect, 0.08, 260);

    const forward = [
      Math.sin(camera.yaw) * Math.cos(camera.pitch),
      Math.sin(camera.pitch),
      -Math.cos(camera.yaw) * Math.cos(camera.pitch),
    ];
    const eye = camera.position;
    lookAt(view, eye, [eye[0] + forward[0], eye[1] + forward[1], eye[2] + forward[2]], [0, 1, 0]);
    multiply(viewProjection, projection, view);
    invert(inverseViewProjection, viewProjection);

    cameraRight[0] = Math.cos(camera.yaw);
    cameraRight[1] = 0;
    cameraRight[2] = Math.sin(camera.yaw);
    const upX = -Math.sin(camera.yaw) * Math.sin(camera.pitch);
    const upY = Math.cos(camera.pitch);
    const upZ = -Math.cos(camera.yaw) * Math.sin(camera.pitch);
    cameraUp[0] = upX;
    cameraUp[1] = upY;
    cameraUp[2] = upZ;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(FOG_COLOR[0], FOG_COLOR[1], FOG_COLOR[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // sky
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(skyProgram);
    gl.uniformMatrix4fv(skyLoc.inverse, false, inverseViewProjection);
    gl.uniform3fv(skyLoc.camera, eye);
    gl.uniform3fv(skyLoc.top, SKY_TOP);
    gl.uniform3fv(skyLoc.horizon, SKY_HORIZON);
    gl.uniform3fv(skyLoc.sun, SUN_DIR);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(skyLoc.position);
    gl.vertexAttribPointer(skyLoc.position, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(skyLoc.position);

    // world
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(worldProgram);
    gl.uniformMatrix4fv(worldLoc.projection, false, projection);
    gl.uniformMatrix4fv(worldLoc.view, false, view);
    gl.uniform2f(worldLoc.fog, FOG_NEAR, FOG_FAR);
    gl.uniform3fv(worldLoc.fogColor, FOG_COLOR);
    for (const mesh of meshes.values()) {
      if (!mesh.count) continue;
      bindMesh(mesh);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    // props and particles: both sides, no culling, so crossed blades read from every angle
    gl.disable(gl.CULL_FACE);
    const props = buildProps(scene.props, scene.time);
    if (props.positions.length) {
      uploadDynamic(buffers.propsPosition, buffers.propsColor, props.positions, props.colors);
      bindMesh({ position: buffers.propsPosition, color: buffers.propsColor });
      gl.drawArrays(gl.TRIANGLES, 0, props.positions.length / 3);
    }

    const particles = buildParticles(scene.particles);
    if (particles.positions.length) {
      uploadDynamic(buffers.particlesPosition, buffers.particlesColor, particles.positions, particles.colors);
      bindMesh({ position: buffers.particlesPosition, color: buffers.particlesColor });
      gl.drawArrays(gl.TRIANGLES, 0, particles.positions.length / 3);
    }

    // the outline of the block under the crosshair
    const highlight = buildHighlight(scene.highlight);
    if (highlight.positions.length) {
      uploadDynamic(buffers.highlightPosition, buffers.highlightColor, highlight.positions, highlight.colors);
      bindMesh({ position: buffers.highlightPosition, color: buffers.highlightColor });
      gl.drawArrays(gl.LINES, 0, highlight.positions.length / 3);
    }
  }

  return { draw, resize, setChunkMesh, canvas };
}

/** The colour a block chips into, for other modules that want to match the palette. */
export function blockChipColor(blockId) {
  return BLOCKS[blockId]?.color ?? [1, 1, 1];
}
