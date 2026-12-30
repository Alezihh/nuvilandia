// Decoração do prédio 3D: plantas, janelas e os cantos que preenchem as vagas sem projeto (sofás, copa, reunião).
import * as THREE from 'three';
import { box, mat, shade } from './voxel';

export function makePlant(g: THREE.Group, x: number, y: number, z: number, s: number): void {
  g.add(box(0.62 * s, 0.55 * s, 0.62 * s, x, y, z, mat('#ff9f6e')));
  g.add(box(0.95 * s, 0.6 * s, 0.95 * s, x, y + 0.5 * s, z, mat('#3fae6a')));
  g.add(box(0.7 * s, 0.55 * s, 0.7 * s, x + 0.12 * s, y + 0.98 * s, z, mat('#5cc480')));
  g.add(box(0.42 * s, 0.42 * s, 0.42 * s, x - 0.05 * s, y + 1.42 * s, z, mat('#8be0a0')));
}

/** Janela na parede do fundo, com céu e uma nuvenzinha. */
export function makeWindow(g: THREE.Group, x: number, y: number, z: number): void {
  const flat = { shadow: false };
  g.add(box(2.1, 1.45, 0.14, x, y, z, mat('#ffffff'), flat));
  g.add(box(1.85, 1.2, 0.08, x, y + 0.12, z + 0.06, mat('#8edbff', { emissive: '#6ccfff', emissiveIntensity: 0.45 }), flat));
  g.add(box(0.7, 0.2, 0.05, x - 0.3, y + 0.45, z + 0.1, mat('#ffffff'), flat));
  g.add(box(0.36, 0.2, 0.05, x - 0.25, y + 0.58, z + 0.1, mat('#ffffff'), flat));
  g.add(box(0.08, 1.2, 0.08, x, y + 0.12, z + 0.1, mat('#ffffff'), flat));
}

/** Um canto comum para uma vaga sem projeto. */
export function decorate(kind: number, color: string, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const back = z - 2.7;
  makeWindow(g, x, y + 1.5, back - 0.36);
  g.add(box(6.4, 0.05, 4, x, y + 0.04, z + 0.4, mat(shade(color, 0.3)), { shadow: false }));
  switch (kind % 3) {
    case 0: {
      // estar: sofá, pufes e mesinha
      const c = '#b79cff';
      g.add(box(4, 0.6, 1.3, x, y + 0.05, z - 0.8, mat(c)));
      g.add(box(4, 1.1, 0.4, x, y + 0.3, z - 1.4, mat(c)));
      for (const sx of [-1.95, 1.95]) g.add(box(0.4, 0.85, 1.3, x + sx, y + 0.05, z - 0.8, mat(shade(c, -0.12))));
      g.add(box(0.7, 0.55, 0.25, x - 1.1, y + 0.62, z - 1, mat('#ffd66e')));
      g.add(box(0.7, 0.55, 0.25, x + 1.1, y + 0.62, z - 1, mat('#f28fb8')));
      g.add(box(1.7, 0.14, 1, x, y + 0.45, z + 1, mat('#ffffff')));
      g.add(box(0.9, 0.42, 0.5, x, y + 0.05, z + 1, mat('#e3a35f')));
      for (const [sx, k] of [[-2.4, '#ff7a8a'], [2.4, '#6ee0d4']] as const) g.add(box(1.1, 0.7, 1.1, x + sx, y + 0.05, z + 1.2, mat(k)));
      break;
    }
    case 1: {
      // copa: balcão, cafeteira, geladeira e banquetas
      g.add(box(4.4, 1.05, 0.9, x - 0.6, y, back + 0.5, mat('#7fd4ff')));
      g.add(box(4.6, 0.14, 1.05, x - 0.6, y + 1.03, back + 0.5, mat('#ffffff')));
      g.add(box(0.7, 0.8, 0.6, x - 1.9, y + 1.15, back + 0.5, mat('#ff7a8a')));
      for (const k of [0, 1, 2]) g.add(box(0.22, 0.24, 0.22, x - 0.9 + k * 0.4, y + 1.16, back + 0.6, mat(['#ffd66e', '#8fe3a8', '#b79cff'][k])));
      g.add(box(1.3, 2.7, 1, x + 2.7, y, back + 0.55, mat('#8fe3a8')));
      g.add(box(0.1, 0.8, 0.08, x + 2.25, y + 1.5, back + 1.08, mat('#ffffff'), { shadow: false }));
      g.add(box(2.4, 0.14, 1.4, x, y + 0.85, z + 0.9, mat('#ffffff')));
      g.add(box(0.4, 0.85, 0.4, x, y, z + 0.9, mat('#e3a35f')));
      for (const sx of [-1.8, 1.8]) g.add(box(0.7, 0.6, 0.7, x + sx, y, z + 0.9, mat('#ff9f6e')));
      break;
    }
    default: {
      // reunião: mesa redonda, cadeiras e quadro branco
      g.add(box(2.8, 1.5, 0.12, x, y + 1.45, back - 0.18, mat('#ffffff'), { shadow: false }));
      for (const [k, c] of ['#ff7a8a', '#7fd4ff', '#ffd66e', '#8fe3a8'].entries()) g.add(box(0.4, 0.4, 0.05, x - 0.9 + k * 0.6, y + 1.9 + (k % 2) * 0.35, back - 0.1, mat(c), { shadow: false }));
      g.add(box(3.4, 0.16, 1.7, x, y + 0.8, z + 0.2, mat('#ffffff')));
      g.add(box(1.4, 0.8, 0.7, x, y, z + 0.2, mat('#e3a35f')));
      for (const sx of [-1.1, 1.1]) {
        g.add(box(0.8, 0.5, 0.7, x + sx, y, z - 1.1, mat('#f28fb8')));
        g.add(box(0.8, 0.9, 0.16, x + sx, y + 0.4, z - 1.45, mat('#f28fb8')));
        g.add(box(0.8, 0.5, 0.7, x + sx, y, z + 1.6, mat('#6ee0d4')));
      }
    }
  }
  makePlant(g, x + 3.7, y, back + 0.6, 0.9);
  return g;
}
