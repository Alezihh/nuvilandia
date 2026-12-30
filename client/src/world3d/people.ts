// Personagens em volume: o sprite de cada pose vira geometria uma vez e fica guardado.
import * as THREE from 'three';
import type { Sprite } from '../art/api';
import { pixelsOf, VoxelBuilder } from './voxel';

/** Personagens um pouco mais altos que o sprite: a câmera os vê de cima. */
export const TALL = 1.12;
const MAX = 700;
/** Quadros prontos: os mais antigos saem da placa de vídeo (voltam sozinhos se forem usados de novo). */
const cache = new Map<HTMLCanvasElement, THREE.BufferGeometry>();

/** O sprite da pose, arredondado, com os pés na origem e a frente para +z. */
export function personGeometry(s: Sprite): THREE.BufferGeometry {
  let g = cache.get(s.canvas);
  if (!g) {
    if (cache.size >= MAX) {
      const [old, geo] = cache.entries().next().value!;
      geo.dispose();
      cache.delete(old);
    }
    const p = pixelsOf(s.canvas);
    g = new VoxelBuilder().puff(p, { y0: 0, y1: Math.min(p.h, s.ay + 1) }, -s.ax, 0, 0, 5, TALL).build();
    cache.set(s.canvas, g);
  }
  return g;
}
