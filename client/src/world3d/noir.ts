// O visual noturno da vista 3D: móveis pretos, paredes de grafite e contornos em neon, por cima da mesma arte do 2D.
// Plantas, livros, telas e enfeites coloridos continuam com a cor deles; madeira, branco e estofados viram grafite.
import { hexOf } from './voxel';

export const NEON = hexOf('#ffe11f');
/** Neon de cada sala, pela vaga dela no andar. */
export const PROJECT_COLORS = ['#ffd21f', '#19e0d0', '#9a7bff', '#ff7a1f', '#46e06a', '#ff5fa2', '#4aa8ff', '#e8f04a'] as const;
export const projectColor = (slot: number): string => PROJECT_COLORS[((slot % PROJECT_COLORS.length) + PROJECT_COLORS.length) % PROJECT_COLORS.length];

const cache = new Map<number, number>();

/** A cor de um pixel de móvel ou parede no visual noturno. */
export function noir(c: number): number {
  const hit = cache.get(c);
  if (hit !== undefined) return hit;
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const sat = max ? d / max : 0;
  let hue = 0;
  if (d) hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue *= 60;
  const wood = hue >= 14 && hue <= 46 && !(sat > 0.75 && max > 0.85);
  const cloth = hue >= 235 && hue <= 285;
  let out = c;
  if (sat < 0.38 || wood || cloth) {
    const v = 0.07 + Math.pow(0.3 * r + 0.59 * g + 0.11 * b, 1.25) * 0.36;
    const q = (k: number) => Math.min(255, Math.round(v * k * 255));
    out = (q(0.98) << 16) | (q(0.97) << 8) | q(1.16);
  }
  cache.set(c, out);
  return out;
}

/** Escurece um piso já pintado, guardando um pouco da cor e do desenho dele. */
export function noirFloor(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'saturation';
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#6e7298';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
