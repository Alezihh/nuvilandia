// A mesma luz do escritório 2D (render/lighting.ts), em 3D: um mapa visto de cima (exterior azulado de noite, salas
// acesas ou à meia-luz, halos dos abajures e postes) que multiplica a cor de tudo, conforme o lugar no chão.
import * as THREE from 'three';
import { ambientAt, mixRgb, rgbCss, type Ambient, type Rgb } from '../world/render/daylight';

/** Px de mundo por pixel do mapa. */
const SCALE = 4;
const DARK_ROOM: Rgb = [112, 112, 140];
const LAMP: Rgb = [255, 232, 188];
const STREET: Rgb = [255, 214, 150];

export interface LitArea {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 = apagada, 1 = acesa; -1 = área comum (corredor, recepção). */
  lit: number;
}

export interface Lamp {
  x: number;
  y: number;
  street?: boolean;
}

export class LightMap {
  readonly tex: THREE.CanvasTexture;
  private readonly cv = document.createElement('canvas');
  private key = '';
  /** x, y, 1/w, 1/h do mapa no chão. */
  readonly rect = new THREE.Vector4(0, 0, 1, 1);
  private readonly uniforms: { uLm: { value: THREE.Texture }; uLmRect: { value: THREE.Vector4 } };

  constructor() {
    this.cv.width = this.cv.height = 4;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.uniforms = { uLm: { value: this.tex }, uLmRect: { value: this.rect } };
  }

  /** Faz o material receber a luz do mapa. */
  apply<T extends THREE.Material>(m: T): T {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLmPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 lmPos = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nlmPos = instanceMatrix * lmPos;\n#endif\nvLmPos = (modelMatrix * lmPos).xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLmPos;\nuniform sampler2D uLm;\nuniform vec4 uLmRect;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 lmUv = (vLmPos - uLmRect.xy) * uLmRect.zw;\ndiffuseColor.rgb *= texture2D(uLm, vec2(lmUv.x, 1.0 - lmUv.y)).rgb;');
    };
    m.customProgramCacheKey = () => 'nuvi-lm';
    return m;
  }

  update(hour: number, bounds: { x: number; y: number; w: number; h: number }, areas: readonly LitArea[], lamps: readonly Lamp[], origin: { x: number; z: number }): Ambient {
    this.rect.set(bounds.x + origin.x, bounds.y + origin.z, 1 / bounds.w, 1 / bounds.h);
    const a = ambientAt(hour);
    const key = `${Math.round(a.night * 100)}|${a.outside}|${bounds.w}|${lamps.length}|${areas.map((r) => `${r.x},${r.y},${Math.round(r.lit * 16)}`).join(';')}`;
    if (key === this.key) return a;
    this.key = key;
    const w = Math.ceil(bounds.w / SCALE);
    const h = Math.ceil(bounds.h / SCALE);
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w;
      this.cv.height = h;
      this.tex.dispose();
    }
    const c = this.cv.getContext('2d')!;
    c.setTransform(1 / SCALE, 0, 0, 1 / SCALE, -bounds.x / SCALE, -bounds.y / SCALE);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = rgbCss(a.outside);
    c.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
    for (const r of areas) {
      c.fillStyle = rgbCss(r.lit < 0 ? mixRgb(a.inside, a.dim, 0.18) : mixRgb(DARK_ROOM, a.inside, r.lit));
      c.fillRect(r.x, r.y, r.w, r.h);
    }
    if (a.night > 0.2) {
      c.globalCompositeOperation = 'lighten';
      for (const l of lamps) {
        const col = l.street ? STREET : LAMP;
        const rad = l.street ? 64 : 58;
        const g = c.createRadialGradient(l.x, l.y, 0, l.x, l.y, rad);
        const k = (v: number) => `rgba(${col.join(',')},${v * a.night})`;
        g.addColorStop(0, k(1));
        g.addColorStop(0.35, k(0.75));
        g.addColorStop(1, k(0));
        c.fillStyle = g;
        c.fillRect(l.x - rad, l.y - rad, rad * 2, rad * 2);
      }
    }
    this.tex.needsUpdate = true;
    return a;
  }

  dispose(): void {
    this.tex.dispose();
  }
}
