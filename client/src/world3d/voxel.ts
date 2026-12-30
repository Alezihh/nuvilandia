// Peças em voxel do prédio 3D: materiais compartilhados, caixas, textos em textura e o personagem feito de cubos.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const geos = new Map<string, THREE.BufferGeometry>();

/** Caixa de cantos arredondados (visual de brinquedo), uma geometria por medida. */
export function geo(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let g = geos.get(key);
  if (!g) {
    const min = Math.min(w, h, d);
    g = min < 0.07 ? new THREE.BoxGeometry(w, h, d).toNonIndexed() : new RoundedBoxGeometry(w, h, d, 2, Math.min(0.11, min * 0.28));
    geos.set(key, g);
  }
  return g;
}
const mats = new Map<string, THREE.MeshStandardMaterial>();

/** Material fosco de uma cor (um por cor, reaproveitado). */
export function mat(color: string, opts: { emissive?: string; emissiveIntensity?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? 0}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0 });
    if (opts.emissive) {
      m.emissive = new THREE.Color(opts.emissive);
      m.emissiveIntensity = opts.emissiveIntensity ?? 1;
    }
    mats.set(key, m);
  }
  return m;
}

/** Uma caixa de tamanho (w, h, d) com o centro da BASE em (x, y, z). */
export function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: { shadow?: boolean; receive?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = opts.shadow ?? true;
  m.receiveShadow = opts.receive ?? true;
  return m;
}

/**
 * Junta as peças paradas numa malha por material: um prédio com dezenas de salas vira poucas chamadas de desenho.
 * Ficam de fora as peças com `userData.live` (telas) e as que não usam os materiais de cor (placas).
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const shared = new Set<THREE.Material>(mats.values());
  const groups = new Map<string, { material: THREE.Material; cast: boolean; list: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.userData.live) return;
    const m = o.material as THREE.Material;
    if (!shared.has(m)) return;
    const key = `${m.uuid}|${o.castShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { material: m, cast: o.castShadow, list: [] }));
    g.list.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
    gone.push(o);
  });
  for (const o of gone) o.removeFromParent();
  for (const g of groups.values()) {
    const merged = mergeGeometries(g.list);
    for (const x of g.list) x.dispose();
    const mesh = new THREE.Mesh(merged, g.material);
    mesh.castShadow = g.cast;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

/** Libera da placa de vídeo o que é só desta árvore (a caixa, os materiais de cor e as texturas são compartilhados). */
export function disposeTree(root: THREE.Object3D): void {
  const shared = new Set<THREE.Material>(mats.values());
  const cached = new Set<THREE.BufferGeometry>(geos.values());
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (!cached.has(o.geometry)) o.geometry.dispose();
      if (!shared.has(o.material as THREE.Material)) (o.material as THREE.Material).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    } else if (o instanceof THREE.Sprite) o.material.dispose();
  });
}

/** Clareia (t > 0) ou escurece (t < 0) uma cor hex. */
export function shade(hex: string, t: number): string {
  const c = new THREE.Color(hex);
  const target = t > 0 ? new THREE.Color('#ffffff') : new THREE.Color('#0b0f24');
  c.lerp(target, Math.abs(t));
  return `#${c.getHexString()}`;
}

const FONT = '"Pixelify Sans", "Inter", system-ui, sans-serif';
const textCache = new Map<string, THREE.CanvasTexture>();

/** Texto numa textura (placas, etiquetas). Fica em cache pela combinação de texto e cores. */
export function textTexture(text: string, o: { bg: string; fg: string; accent?: string; px?: number }): { tex: THREE.CanvasTexture; aspect: number } {
  const px = o.px ?? 48;
  const key = `${text}|${o.bg}|${o.fg}|${o.accent ?? ''}|${px}`;
  let tex = textCache.get(key);
  const pad = px * 0.5;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `700 ${px}px ${FONT}`;
  const w = Math.ceil(measure.measureText(text).width + pad * 2 + (o.accent ? px * 0.5 : 0));
  const h = Math.ceil(px * 1.5);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = o.bg;
    const r = px * 0.3;
    g.beginPath();
    g.roundRect(0, 0, w, h, r);
    g.fill();
    if (o.accent) {
      g.fillStyle = o.accent;
      g.fillRect(pad * 0.6, h * 0.25, px * 0.22, h * 0.5);
    }
    g.fillStyle = o.fg;
    g.font = `700 ${px}px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(text, pad + (o.accent ? px * 0.5 : 0), h / 2 + px * 0.05);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textCache.set(key, tex);
  }
  return { tex, aspect: w / h };
}

/** Etiqueta que sempre olha para a câmera, com altura `height` em unidades do mundo. */
export function label(text: string, height: number, o: { bg: string; fg: string; accent?: string }): THREE.Sprite {
  const { tex, aspect } = textTexture(text, o);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  s.scale.set(height * aspect, height, 1);
  s.renderOrder = 10;
  return s;
}

/** Placa plana (parede, fachada), de largura máxima `maxW` e altura `h`. */
export function plate(text: string, h: number, maxW: number, o: { bg: string; fg: string; accent?: string }): THREE.Mesh {
  const { tex, aspect } = textTexture(text, { ...o, px: 64 });
  const w = Math.min(maxW, h * aspect);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / aspect), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}

// ------------------------------------------------------------------ personagem

export interface VoxelLook {
  skin: string;
  hair: string;
  hairStyle: string;
  eyes: string;
  top: string;
  topAccent: string;
  bottom: string;
  shoes: string;
  accessory: string;
  accessoryColor: string;
  look: 'f' | 'm';
}

export type Pose = 'typing' | 'waving' | 'resting' | 'standing';

/** Personagem de brinquedo: cabeça grande, olhos vivos e bochechas; pernas e braços com pivô. Altura ~1,9. */
export class VoxelPerson {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly eyes = new THREE.Group();
  /** Partes que respondem ao clique. */
  readonly pickables: THREE.Object3D[] = [];
  pose: Pose = 'standing';
  private phase = Math.random() * 10;

  constructor(look: VoxelLook) {
    const top = mat(look.top);
    const skin = mat(look.skin);
    const hair = mat(look.hair);
    const dark = mat('#20223a');
    const flat = { shadow: false };

    this.hips.position.y = 0.42;
    for (const sx of [-0.16, 0.16]) {
      this.hips.add(box(0.28, 0.36, 0.3, sx, -0.34, 0, mat(look.bottom)));
      this.hips.add(box(0.3, 0.14, 0.4, sx, -0.42, 0.05, mat(look.shoes)));
    }
    this.body.add(this.hips);
    this.body.add(box(0.7, 0.58, 0.44, 0, 0.38, 0, top));
    this.body.add(box(0.22, 0.34, 0.04, 0, 0.56, 0.215, mat(look.topAccent), flat));
    for (const [g, sx] of [[this.armL, -0.44], [this.armR, 0.44]] as const) {
      g.position.set(sx, 0.86, 0);
      g.add(box(0.2, 0.4, 0.24, 0, -0.36, 0, top));
      g.add(box(0.2, 0.18, 0.22, 0, -0.5, 0, skin));
      this.body.add(g);
    }

    // cabeça grande, com o rosto para a frente (+z)
    this.head.position.y = 0.93;
    this.head.add(box(0.98, 0.84, 0.82, 0, 0, 0, skin));
    for (const sx of [-0.23, 0.23]) {
      const e = new THREE.Group();
      e.position.set(sx, 0.36, 0.42);
      e.add(box(0.14, 0.22, 0.03, 0, -0.11, 0, dark, flat));
      e.add(box(0.05, 0.07, 0.02, 0.025, 0.02, 0.02, mat('#ffffff'), flat));
      this.eyes.add(e);
    }
    this.head.add(this.eyes);
    for (const sx of [-0.36, 0.36]) this.head.add(box(0.14, 0.07, 0.02, sx, 0.17, 0.412, mat('#f79ab0'), flat));
    this.head.add(box(0.15, 0.05, 0.02, 0, 0.14, 0.412, mat(shade(look.skin, -0.45)), flat));
    this.addHair(look, hair);
    this.addAccessory(look);
    this.body.add(this.head);

    this.root.add(this.body);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) this.pickables.push(o);
    });
  }

  private addHair(look: VoxelLook, hair: THREE.Material): void {
    const add = (w: number, h: number, d: number, x: number, y: number, z: number) => this.head.add(box(w, h, d, x, y, z, hair));
    const st = look.hairStyle;
    if (st === 'bald') return;
    if (st === 'mohawk') {
      add(0.24, 0.42, 0.86, 0, 0.72, -0.02);
      return;
    }
    if (st === 'buzz') {
      add(1.02, 0.2, 0.86, 0, 0.7, -0.02);
      return;
    }
    // base: topo, nuca e franja
    add(1.08, 0.3, 0.94, 0, 0.7, -0.03);
    add(1.08, 0.62, 0.22, 0, 0.24, -0.38);
    for (const sx of [-0.5, 0.5]) add(0.12, 0.42, 0.5, sx, 0.42, -0.14);
    if (st === 'side_part') add(0.7, 0.18, 0.12, -0.16, 0.64, 0.42);
    else add(1.02, 0.16, 0.12, 0, 0.66, 0.42);
    if (st === 'spiky') for (const x of [-0.34, 0, 0.34]) add(0.24, 0.3, 0.3, x, 0.9, 0);
    if (st === 'afro' || st === 'curly') {
      const k = st === 'afro' ? 0.2 : 0.1;
      add(1.08 + k * 2, 0.5 + k, 1 + k, 0, 0.66, -0.1);
      for (const sx of [-0.56, 0.56]) add(0.26 + k, 0.5, 0.6, sx, 0.34, -0.14);
    }
    if (st === 'bob' || st === 'long' || st === 'wavy') {
      const len = st === 'bob' ? 0.5 : 0.95;
      add(1.12, len, 0.24, 0, 0.35 - len, -0.38);
      for (const sx of [-0.52, 0.52]) add(0.16, len, 0.46, sx, 0.5 - len, -0.16);
    }
    if (st === 'ponytail') add(0.3, 0.8, 0.28, 0, -0.1, -0.6);
    if (st === 'bun') add(0.44, 0.36, 0.44, 0, 0.96, -0.12);
    if (st === 'pigtails') for (const sx of [-0.68, 0.68]) add(0.28, 0.66, 0.3, sx, -0.04, -0.12);
  }

  private addAccessory(look: VoxelLook): void {
    const c = mat(look.accessoryColor);
    const flat = { shadow: false };
    const a = look.accessory;
    if (a === 'cap' || a === 'beanie') {
      this.head.add(box(1.14, 0.34, 1, 0, 0.74, -0.02, c));
      if (a === 'cap') this.head.add(box(0.8, 0.08, 0.34, 0, 0.74, 0.6, c));
      else this.head.add(box(0.28, 0.24, 0.28, 0, 1.06, -0.02, mat('#ffffff')));
    }
    if (a === 'headphones') {
      this.head.add(box(1.2, 0.1, 0.2, 0, 1, -0.05, c));
      for (const sx of [-0.58, 0.58]) {
        this.head.add(box(0.16, 0.36, 0.34, sx, 0.26, 0, c));
        this.head.add(box(0.08, 0.5, 0.16, sx, 0.52, -0.05, c));
      }
    }
    if (a === 'sunglasses') for (const sx of [-0.23, 0.23]) this.head.add(box(0.32, 0.2, 0.05, sx, 0.27, 0.45, mat('#20223a'), flat));
    if (a === 'glasses') {
      for (const sx of [-0.23, 0.23]) {
        for (const dy of [0.21, 0.49]) this.head.add(box(0.32, 0.04, 0.04, sx, dy, 0.45, c, flat));
        for (const dx of [-0.15, 0.15]) this.head.add(box(0.04, 0.3, 0.04, sx + dx, 0.22, 0.45, c, flat));
      }
    }
    if (a === 'bow') for (const sx of [-0.14, 0.14]) this.head.add(box(0.24, 0.22, 0.14, 0.3 + sx, 0.92, 0.3, c));
  }

  /** Anima a pose (chamado a cada quadro). */
  update(dt: number): void {
    this.phase += dt;
    const t = this.phase;
    const seated = this.pose === 'typing' || this.pose === 'resting';
    this.hips.rotation.x = seated ? -Math.PI / 2 : 0;
    this.body.position.y = seated ? 0.14 : 0;
    this.head.rotation.set(0, 0, 0);
    this.armL.rotation.set(0, 0, 0);
    this.armR.rotation.set(0, 0, 0);
    this.body.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
    // piscada
    this.eyes.children.forEach((e) => (e.scale.y = t % 3.7 < 0.13 ? 0.12 : 1));
    if (this.pose === 'typing') {
      this.armL.rotation.x = -1.2 + Math.sin(t * 16) * 0.13;
      this.armR.rotation.x = -1.2 + Math.sin(t * 16 + 1.7) * 0.13;
      this.head.rotation.x = 0.06 + Math.sin(t * 3) * 0.03;
      this.head.rotation.y = Math.sin(t * 0.9) * 0.1;
    } else if (this.pose === 'waving') {
      this.body.position.y = Math.abs(Math.sin(t * 5)) * 0.14;
      this.armR.rotation.x = Math.PI;
      this.armR.rotation.z = 0.35 + Math.sin(t * 9) * 0.35;
      this.head.rotation.z = Math.sin(t * 4) * 0.08;
    } else {
      this.head.rotation.y = Math.sin(t * 0.6) * 0.35;
      this.head.rotation.x = this.pose === 'resting' ? 0.08 : 0;
    }
  }
}
