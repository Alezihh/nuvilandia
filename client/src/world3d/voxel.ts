// Pixel art em volume: cada sprite do escritório 2D vira geometria com os MESMOS pixels (um quadradinho por pixel).
// Três jeitos de dar corpo a um pedaço do sprite:
//   up    — em pé, com fundura (frentes de móveis, paredes, quadros);
//   top   — deitado (tampos de mesa, assentos);
//   puff  — em pé e arredondado, mais gordo no meio (plantas, abajures, personagens).
// Tudo em px de mundo: x = leste, y = altura, z = sul (o y do 2D).
import * as THREE from 'three';

export interface Pixels {
  w: number;
  h: number;
  /** Cor por pixel (0xRRGGBB) ou -1 onde é vazio (transparente ou sombra). */
  c: Int32Array;
}

const pixelCache = new WeakMap<HTMLCanvasElement, Pixels>();

export function pixelsOf(canvas: HTMLCanvasElement): Pixels {
  const hit = pixelCache.get(canvas);
  if (hit) return hit;
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const c = new Int32Array(w * h);
  for (let i = 0; i < c.length; i++) c[i] = d[i * 4 + 3] < 200 ? -1 : (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
  const p = { w, h, c };
  pixelCache.set(canvas, p);
  return p;
}

const linear = new Map<number, [number, number, number]>();
const tmp = new THREE.Color();
function rgb(hex: number): [number, number, number] {
  let v = linear.get(hex);
  if (!v) {
    tmp.setHex(hex);
    linear.set(hex, (v = [tmp.r, tmp.g, tmp.b]));
  }
  return v;
}

const luma = (c: number): number => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;

export const hexOf = (css: string): number => tmp.set(css).getHex();

export interface Region {
  x0?: number;
  x1?: number;
  y0: number;
  y1: number;
}

export class VoxelBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  get empty(): boolean {
    return !this.idx.length;
  }

  /** Filtro de cor aplicado ao que for desenhado daqui em diante (null = a cor do sprite). */
  tone: ((hex: number) => number) | null = null;

  private quad(p: number[], nx: number, ny: number, nz: number, hex: number, k = 1): void {
    const n = this.pos.length / 3;
    const c = rgb(this.tone ? this.tone(hex) : hex);
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      this.nor.push(nx, ny, nz);
      this.col.push(c[0] * k, c[1] * k, c[2] * k);
    }
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  /** Quadro de frente (sul), entre x0..x1 e y0..y1, em z. */
  private front(x0: number, x1: number, y0: number, y1: number, z: number, hex: number): void {
    this.quad([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], 0, 0, 1, hex);
  }

  private side(x: number, y0: number, y1: number, z0: number, z1: number, right: boolean, hex: number): void {
    if (right) this.quad([x, y0, z1, x, y0, z0, x, y1, z0, x, y1, z1], 1, 0, 0, hex, 0.72);
    else this.quad([x, y0, z0, x, y0, z1, x, y1, z1, x, y1, z0], -1, 0, 0, hex, 0.72);
  }

  private roof(x0: number, x1: number, y: number, z0: number, z1: number, hex: number): void {
    this.quad([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0], 0, 1, 0, hex);
  }

  /** Caixa lisa (sem fundo nem costas). */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, face: number, top = face): this {
    this.front(x0, x1, y0, y1, z1, face);
    this.side(x0, y0, y1, z0, z1, false, face);
    this.side(x1, y0, y1, z0, z1, true, face);
    this.roof(x0, x1, y1, z0, z1, top);
    // costas: só para a sombra e para quem gira a câmera
    this.quad([x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], 0, 0, -1, face, 0.7);
    return this;
  }

  /** Sprite em pé: frente em `z`, fundura `depth` para trás. `sy` estica a altura. */
  up(p: Pixels, r: Region, ox: number, base: number, z: number, depth: number, o: { sy?: number; top?: number } = {}): this {
    const { x0 = 0, x1 = p.w, y0, y1 } = r;
    const sy = o.sy ?? 1;
    const at = (x: number, y: number) => (x < x0 || x >= x1 || y < y0 || y >= y1 ? -1 : p.c[y * p.w + x]);
    for (let y = Math.max(0, y0); y < Math.min(p.h, y1); y++) {
      const yb = base + (y1 - y - 1) * sy;
      const yt = yb + sy;
      for (let x = Math.max(0, x0); x < Math.min(p.w, x1); ) {
        const c = at(x, y);
        let e = x + 1;
        while (e < x1 && at(e, y) === c) e++;
        if (c >= 0) {
          this.front(ox + x, ox + e, yb, yt, z, c);
          if (at(x - 1, y) < 0) this.side(ox + x, yb, yt, z - depth, z, false, c);
          if (at(e, y) < 0) this.side(ox + e, yb, yt, z - depth, z, true, c);
          // topo: trechos sem pixel em cima
          for (let a = x; a < e; ) {
            if (at(a, y - 1) >= 0) {
              a++;
              continue;
            }
            let b = a + 1;
            while (b < e && at(b, y - 1) < 0) b++;
            this.roof(ox + a, ox + b, yt, z - depth, z, o.top ?? c);
            a = b;
          }
        }
        x = e;
      }
    }
    return this;
  }

  /** Sprite deitado na altura `h`, das linhas y0..y1 esticadas entre z0 (fundo) e z1 (frente). `hide` tira o que está
   *  em pé sobre o tampo (o monitor), repetindo a cor da coluna `from` naquela linha. */
  top(p: Pixels, r: Region, ox: number, h: number, z0: number, z1: number, hide?: { x0: number; x1: number; y1: number; from: number }): this {
    const { x0 = 0, x1 = p.w, y0, y1 } = r;
    const k = (z1 - z0) / (y1 - y0);
    for (let y = y0; y < y1; y++) {
      const at = (x: number) => p.c[y * p.w + (hide && y < hide.y1 && x >= hide.x0 && x < hide.x1 ? hide.from : x)];
      for (let x = x0; x < x1; ) {
        const c = at(x);
        let e = x + 1;
        while (e < x1 && at(e) === c) e++;
        if (c >= 0) this.roof(ox + x, ox + e, h, z0 + (y - y0) * k, z0 + (y - y0 + 1) * k, c);
        x = e;
      }
    }
    return this;
  }

  /** Sprite em pé e arredondado em volta de `z`: a fundura cresce da borda para o meio até `max`. */
  puff(p: Pixels, r: Region, ox: number, base: number, z: number, max: number, sy = 1): this {
    const { x0 = 0, x1 = p.w, y0, y1 } = r;
    const w = x1 - x0;
    const h = y1 - y0;
    const at = (x: number, y: number) => (x < 0 || x >= w || y < 0 || y >= h ? -1 : p.c[(y + y0) * p.w + x + x0]);
    // distância até a borda, na linha: corpo redondo como um torno
    const half = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; ) {
        if (at(x, y) < 0) {
          x++;
          continue;
        }
        let e = x + 1;
        while (e < w && at(e, y) >= 0) e++;
        const rad = (e - x) / 2;
        for (let i = x; i < e; i++) {
          const u = (i + 0.5 - x - rad) / rad;
          half[y * w + i] = Math.max(1, Math.round(Math.min(max, rad) * Math.sqrt(Math.max(0, 1 - u * u))));
        }
        x = e;
      }
    }
    // visto de cima, o contorno escuro do sprite viraria espinhos: o topo usa a cor de dentro
    const crown = (x: number, y: number, c: number) => {
      for (let k = 1; k <= 2; k++) {
        const n = at(x, y + k);
        if (n >= 0 && luma(n) > luma(c) + 12) return n;
      }
      return c;
    };
    const hf = (x: number, y: number) => (at(x, y) < 0 ? 0 : half[y * w + x]);
    for (let y = 0; y < h; y++) {
      const yb = base + (h - y - 1) * sy;
      const yt = yb + sy;
      for (let x = 0; x < w; ) {
        const c = at(x, y);
        const d = hf(x, y);
        let e = x + 1;
        while (e < w && at(e, y) === c && hf(e, y) === d) e++;
        if (c >= 0) {
          const X = ox + x0;
          this.front(X + x, X + e, yb, yt, z + d, c);
          const l = hf(x - 1, y);
          const rr = hf(e, y);
          if (l < d) this.side(X + x, yb, yt, l ? z + l : z - d, z + d, false, c);
          if (rr < d) this.side(X + e, yb, yt, rr ? z + rr : z - d, z + d, true, c);
          for (let i = x; i < e; i++) {
            const u = hf(i, y - 1);
            if (u < d) this.roof(X + i, X + i + 1, yt, u ? z + u : z - d, z + d, crown(i, y, c));
          }
        }
        x = e;
      }
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
    return g;
  }
}
