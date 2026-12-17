import * as THREE from 'three';
import { rng } from './noise.js';

// Texturas procedurales hechas en la placa de video: un triángulo que cubre todo, dibujado una vez en un render target
// con mipmaps (LinearMipmapLinear) y anisotropía máxima. El ruido sale de una baldosa suave hecha en la CPU (ruido de
// valor con interpolación quíntica, 32 píxeles por celda: sin escalones) que el shader lee a varias escalas (fbm).
// Así el shader es chico: el ruido calculado en GLSL tardaba 0,3 a 1 s en compilar la primera vez (D3D).

const TILE = 256, CELLS = 8; // la baldosa se repite cada CELLS unidades de ruido

let tile = null;
/** Baldosa de ruido 256×256: 4 canales independientes, sin costura. Se hace una vez (≈ unos ms). */
export function noiseTile() {
  if (tile) return tile;
  const r = rng(91), lat = Float32Array.from({ length: CELLS * CELLS * 4 }, r), data = new Uint8Array(TILE * TILE * 4);
  const q = (t) => t * t * t * (t * (t * 6 - 15) + 10), k = CELLS / TILE;
  for (let y = 0; y < TILE; y++) {
    const fy = (y + 0.5) * k, j = Math.floor(fy), v = q(fy - j), r0 = (j % CELLS) * CELLS * 4, r1 = ((j + 1) % CELLS) * CELLS * 4;
    for (let x = 0; x < TILE; x++) {
      const fx = (x + 0.5) * k, i = Math.floor(fx), u = q(fx - i), c0 = (i % CELLS) * 4, c1 = ((i + 1) % CELLS) * 4, o = (y * TILE + x) * 4;
      for (let c = 0; c < 4; c++) {
        const a = lat[r0 + c0 + c] + (lat[r0 + c1 + c] - lat[r0 + c0 + c]) * u, b = lat[r1 + c0 + c] + (lat[r1 + c1 + c] - lat[r1 + c0 + c]) * u;
        data[o + c] = (a + (b - a) * v) * 255 + 0.5; // Uint8Array trunca
      }
    }
  }
  tile = new THREE.DataTexture(data, TILE, TILE);
  Object.assign(tile, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return tile;
}

// El GLSL va desenrollado desde acá (sin bucles ni índices variables): así compila rápido también en D3D.
const OCT = [2, 3, 4, 5];
// fbmN(p): N octavas sobre la baldosa, una lectura cada una (canal distinto), giradas para que no se vea que se
// repite; p.z corre el plano. fbmWrapN(q): sin girar y con escala x2 justa: si q.x da una vuelta de CELLS·k, cierra.
const fbmFn = (name, n, wrap) => {
  let norm = 0, body = '';
  for (let i = 0; i < n; i++) {
    const a = 0.5 ** (i + 1);
    norm += a;
    body += `\n  s += ${a} * textureGrad(tNoise, q / ${CELLS.toFixed(1)}${wrap ? ` + ${(i * 0.37).toFixed(2)}` : ''}, dx, dy).${'rgba'[i % 4]};`;
    if (i < n - 1) body += wrap ? ' q *= 2.0; dx *= 2.0; dy *= 2.0;' : ' q = ROT * q + vec2(17.1, 9.3); dx = ROT * dx; dy = ROT * dy;';
  }
  return `float ${name}(${wrap ? 'vec2 q' : 'vec3 p'}) {
  ${wrap ? '' : 'vec2 q = p.xy + p.z * vec2(1.7, 9.2);'}
  vec2 dx = dFdx(q) / ${CELLS.toFixed(1)}, dy = dFdy(q) / ${CELLS.toFixed(1)};
  float s = 0.0;${body}
  return clamp(0.5 + (s / ${norm} - 0.5) * 1.8, 0.0, 1.0);
}`;
};
let cellTex = null;
/** Baldosa de celdas 256×256 (8×8 celdas, sin costura): r = distancia al punto más cercano, g = su número al azar. */
export function cellTile() {
  if (cellTex) return cellTex;
  const r = rng(57), pts = Float32Array.from({ length: CELLS * CELLS * 3 }, r), data = new Uint8Array(TILE * TILE * 4), k = CELLS / TILE;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const fx = (x + 0.5) * k, fy = (y + 0.5) * k, i = Math.floor(fx), j = Math.floor(fy);
    let best = 9, id = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = (((j + dy + CELLS) % CELLS) * CELLS + ((i + dx + CELLS) % CELLS)) * 3, ex = i + dx + pts[c] - fx, ey = j + dy + pts[c + 1] - fy, d = ex * ex + ey * ey;
      if (d < best) { best = d; id = pts[c + 2]; }
    }
    const o = (y * TILE + x) * 4;
    data[o] = Math.min(1, Math.sqrt(best)) * 255 + 0.5;
    data[o + 1] = id * 255 + 0.5;
    data[o + 3] = 255;
  }
  cellTex = new THREE.DataTexture(data, TILE, TILE);
  Object.assign(cellTex, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
  return cellTex;
}

const NOISE = /* glsl */ `
uniform sampler2D tNoise, tCells;
const mat2 ROT = mat2(0.8, 0.6, -0.6, 0.8) * 2.03;
${OCT.map((n) => fbmFn(`fbm${n}`, n, false) + '\n' + fbmFn(`fbmWrap${n}`, n, true)).join('\n')}
// Celdas (Worley) de la baldosa tCells: distancia al punto más cercano (en celdas) y un número al azar de esa celda.
// Se repite cada ${CELLS} celdas en x e y (n: período pedido, tiene que ser múltiplo de ${CELLS}; acá no se usa).
vec2 cells(vec2 p, float n) { return texture(tCells, p / ${CELLS.toFixed(1)}).rg; }
`;

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const TRI = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const CAM = new THREE.Camera();

/**
 * Prepara una textura que se dibuja con `body` (GLSL con `void main()` que escribe `outColor`, con `vUv` y las funciones
 * de ruido). color: true = colores lineales guardados en sRGB (sin escalones en los oscuros); false = datos.
 * La textura existe ya (vacía); `run(renderer)` la dibuja una vez y genera los mipmaps.
 * @returns {{texture: THREE.Texture, run: (renderer: THREE.WebGLRenderer) => void}}
 */
export function baked(w, h, body, { color = false, uniforms = {}, wrapS = THREE.ClampToEdgeWrapping } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false,
  });
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...uniforms, tNoise: { value: noiseTile() }, tCells: { value: cellTile() } }, vertexShader: `precision highp float;\n${VERT}`,
    fragmentShader: `precision highp float;\nin vec2 vUv;\nout vec4 outColor;\n${NOISE}\n${body}`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(TRI, material);
  quad.frustumCulled = false;
  const run = (renderer) => {
    rt.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const prev = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; // la escena del horneado no tiene luces: que no toque el mapa de sombras
    renderer.setRenderTarget(rt);
    renderer.render(quad, CAM); // three genera los mipmaps al terminar
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = shadows;
    material.dispose();
  };
  // compila el shader sin trabar (KHR_parallel_shader_compile), mientras se compila el resto del producto
  const prepare = (renderer) => renderer.compileAsync(quad, CAM).catch(() => {}); // si falla, run() compila igual
  return { texture: rt.texture, run, prepare };
}

/**
 * Hornea las texturas de `jobs` la primera vez que se dibuja alguno de `meshes` (antes de su dibujo, en el mismo
 * cuadro), como hacen los espejos de three: así el producto no necesita el renderer al armarse.
 * Devuelve prepare(renderer): adelanta la compilación de los shaders (llamarla al compilar un material del producto).
 */
export function bakeOnFirstDraw(meshes, jobs) {
  let done = false, prepared = false;
  const go = (renderer) => {
    if (done) return;
    done = true;
    jobs.forEach((j) => j.run(renderer));
  };
  meshes.forEach((m) => { m.onBeforeRender = go; });
  return (renderer) => {
    if (prepared) return;
    prepared = true;
    queueMicrotask(() => jobs.forEach((j) => j.prepare(renderer))); // después: no compilar adentro de otro compilado
  };
}

/** Unidades de ruido en que se repite la baldosa (para fbmWrap). */
export const NOISE_PERIOD = CELLS;

/** Tamaño de las texturas: 2048 en compu, 1024 en celu (memoria y tiempo de GPU). */
export const bakeSize = () => (matchMedia('(pointer: coarse), (max-width: 900px)').matches ? 1024 : 2048);
