// Como cada móvel do 2D se monta em volume: que linhas do sprite são tampo (deitadas), frente (em pé) ou corpo redondo.
// As linhas são as do sprite desenhado em art/furniture; móvel sem receita vira uma caixa com a frente do sprite.
import { FURNITURE, type FurnitureKind, type FurnitureSprites, type Rect } from '../art/api';
import { hexOf, pixelsOf, type Region, type VoxelBuilder } from './voxel';

/** Tela que o escritório anima (monitor, fliperama): canto superior esquerdo e tamanho, de frente em `z`. */
export interface ScreenSpot {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

const DESK_H = 13;

/** Põe o móvel em `b`; `ax` = centro e `ay` = borda sul do lugar dele no chão (como no 2D). */
export function addFurniture(b: VoxelBuilder, kind: FurnitureKind, variant: string | undefined, s: FurnitureSprites, ax: number, ay: number): ScreenSpot | null {
  const sp = s.base;
  const p = pixelsOf(sp.canvas);
  const ox = ax - sp.ax;
  const g = Math.min(p.h, sp.ay);
  const D = FURNITURE[kind].footprint.h * 16;
  const back = ay - D;
  const up = (r: Region, z: number, depth: number, base = g - r.y1, sy = 1) => b.up(p, r, ox, base, z, depth, { sy });
  const top = (r: Region, h: number, z0: number, z1: number) => b.top(p, r, ox, h, z0, z1);
  const puff = (y0: number, y1: number, max: number, z = ay - D / 2) => b.puff(p, { y0, y1 }, ox, g - y1, z, max);
  const screenAt = (r: Rect | undefined, rowBase: number, base: number, z: number): ScreenSpot | null => (r ? { x: ox + r.x, y: base + rowBase - r.y, z: z + 0.15, w: r.w, h: r.h } : null);

  switch (kind) {
    case 'desk': {
      b.top(p, { y0: 11, y1: 22 }, ox, DESK_H, back, ay, { x0: 8, x1: 27, y1: 15, from: 6 });
      up({ y0: 22, y1: 34 }, ay, D - 1, 0, DESK_H / 12);
      up({ x0: 8, x1: 27, y0: 0, y1: 15 }, back + 5, 2, DESK_H);
      return screenAt(sp.rects?.screen, 15, DESK_H, back + 5);
    }
    case 'desk_back':
      b.top(p, { y0: 2, y1: 14 }, ox, DESK_H, back, ay, { x0: 8, x1: 26, y1: 14, from: 7 });
      up({ y0: 14, y1: 24 }, ay, D - 1, 0, DESK_H / 10);
      up({ x0: 9, x1: 25, y0: 0, y1: 14 }, ay - 3, 2, DESK_H);
      return null;
    case 'office_chair_front':
      up({ y0: 0, y1: 13 }, back + 4, 3, 8);
      top({ y0: 12, y1: 18 }, 8, back + 4, ay - 2);
      up({ y0: 16, y1: 24 }, ay - 2, 10);
      return null;
    case 'office_chair': {
      puff(8, g, 5);
      const f = pixelsOf((s.front ?? sp).canvas);
      const fo = s.front ?? sp;
      b.up(f, { y0: 0, y1: Math.min(f.h, 9) }, ax - fo.ax, 6, ay - 1, 3, { sy: 1.35 });
      return null;
    }
    case 'bookshelf':
    case 'binder_shelf':
      up({ y0: 0, y1: g }, back + 11, 10);
      return null;
    case 'filing_cabinet':
    case 'printer':
    case 'fridge':
    case 'vending_machine':
    case 'coffee_machine':
    case 'microwave':
      up({ y0: 0, y1: g }, ay - 1, 13);
      return null;
    case 'arcade':
      up({ y0: 0, y1: g }, ay - 1, 13);
      return screenAt(sp.rects?.screen, g, 0, ay - 1);
    case 'water_cooler':
      up({ y0: 14, y1: g }, ay - 2, 10);
      b.puff(p, { y0: 0, y1: 14 }, ox, g - 14, ay - 7, 5);
      return null;
    case 'counter':
    case 'counter_sink':
    case 'sink': {
      const t = kind === 'counter' ? 0 : p.h - 21;
      top({ y0: t, y1: t + 8 }, g - t - 8, back, ay);
      up({ y0: t + 8, y1: g }, ay, D);
      if (t > 0) up({ y0: 0, y1: t + 2, x0: 5, x1: 13 }, back + 4, 2, g - t - 8);
      return null;
    }
    case 'meeting_table':
      top({ y0: 0, y1: 25 }, 12, back, ay);
      up({ y0: 25, y1: g }, ay, D - 1);
      return null;
    case 'pingpong_table':
      top({ y0: 3, y1: 28 }, 12, back, ay);
      up({ y0: 28, y1: g }, ay, D - 1);
      b.box(ax - 1, ax + 1, 12, 17, back, ay, hexOf('#e8edf5'));
      return null;
    case 'coffee_table':
      top({ y0: 0, y1: 10 }, 6, back + 1, ay);
      up({ y0: 10, y1: g }, ay, D - 2);
      return null;
    case 'reception_desk':
      top({ y0: 6, y1: 14 }, 18, back, ay);
      up({ y0: 14, y1: g }, ay, D);
      up({ y0: 0, y1: 8, x0: 8, x1: 24 }, back + 6, 3, 18);
      up({ y0: 0, y1: 7, x0: 37, x1: 48 }, back + 7, 4, 18);
      return null;
    case 'sofa':
    case 'armchair':
      if (variant === 'left' || variant === 'right') {
        up({ y0: 0, y1: g }, ay - 1, 13);
        return null;
      }
      if (variant === 'up') {
        // de costas para a câmera: encosto na frente, assento e braços atrás dele
        const seat = p.c[(g - 6) * p.w + (p.w >> 1)];
        const lit = p.c[10 * p.w + (p.w >> 1)];
        b.box(ox + 2, ox + p.w - 2, 0, 8, back + 2, ay - 5, seat, lit);
        for (const x of [ox + 1, ox + p.w - 5]) b.box(x, x + 4, 0, 12, back + 2, ay - 4, seat, lit);
        up({ y0: 7, y1: g }, ay, 5);
        return null;
      }
      {
        const arm = kind === 'sofa' ? 7 : 4;
        up({ y0: 0, y1: 13 }, back + 5, 5, 9);
        top({ y0: 12, y1: 18, x0: arm - 1, x1: p.w - arm + 1 }, 9, back + 5, ay - 1);
        up({ y0: 18, y1: g }, ay - 1, 11);
        for (const x of [0, p.w - arm]) up({ y0: 9, y1: g, x0: x, x1: x + arm }, ay - 0.5, 14);
      }
      return null;
    case 'bench':
      up({ y0: 0, y1: 9 }, back + 4, 2, 10);
      top({ y0: 8, y1: 13 }, 10, back + 4, ay - 1);
      up({ y0: 13, y1: g }, ay - 1, 11);
      return null;
    case 'cafe_chair':
      if (variant === 'down') {
        up({ y0: 0, y1: 11 }, back + 5, 2, 11);
        top({ y0: 11, y1: 15 }, 9, back + 5, ay - 3);
        up({ y0: 15, y1: g }, ay - 3, 8);
      } else up({ y0: 0, y1: g }, ay - 3, variant === 'up' ? 4 : 9);
      return null;
    case 'cafe_table':
      b.top(p, { y0: 3, y1: 10 }, ox, 10, back + 1, ay - 1);
      puff(9, g, 3);
      b.puff(p, { y0: 0, y1: 4, x0: 5, x1: 11 }, ox, 10, ay - 8, 1);
      return null;
    case 'plant_small':
      puff(0, g, 7);
      return null;
    case 'plant_tall':
      puff(0, g, 10);
      return null;
    case 'floor_lamp':
      puff(0, g, 6);
      return null;
    case 'trash_bin':
    case 'stool':
      puff(0, g, 6);
      return null;
    case 'beanbag':
      puff(0, g, 8);
      return null;
    case 'glass_partition': {
      // vidro com moldura clara, na direção da divisória
      const frame = hexOf('#e4e9f1');
      const glass = hexOf('#a9c9dc');
      const [x0, x1, z0, z1] = variant === 'h' ? [ax - 8, ax + 8, ay - 9, ay - 6] : [ax - 1.5, ax + 1.5, back, ay];
      b.box(x0, x1, 0, 6, z0, z1, frame);
      b.box(x0 + (variant === 'h' ? 0 : 0.8), x1 - (variant === 'h' ? 0 : 0.8), 6, 24, z0 + (variant === 'h' ? 1 : 0), z1 - (variant === 'h' ? 1 : 0), glass);
      b.box(x0, x1, 24, 26, z0, z1, frame);
      return null;
    }
    case 'toilet_stall': {
      const h = Math.min(p.h, 32);
      b.up(p, { y0: 0, y1: h }, ox, 0, back + 8, 4);
      for (const x of [ax - 16, ax + 14]) b.box(x, x + 2, 0, 26, back, ay, hexOf('#b9d2dc'), hexOf('#4a5468'));
      return null;
    }
    default:
      up({ y0: 0, y1: g }, ay - 1, Math.min(12, D - 2));
      return null;
  }
}
