// A cidade em volta da torre, sempre de noite: ruas, calçadas, prédios vizinhos com janelas acesas, árvores e postes.
// No fim do ano, com neve.
import * as THREE from 'three';
import { mulberry32 } from '../../../shared/hash';
import { hexOf, VoxelBuilder } from './voxel';

export const NIGHT = '#191920';
const SPAN = 5200;

function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, crisp = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (crisp) t.magFilter = THREE.NearestFilter;
  return t;
}

export class City {
  readonly group = new THREE.Group();
  private readonly snow: THREE.Points | null = null;

  constructor(w: number, d: number, date = new Date()) {
    // de dezembro ao Dia de Reis, com neve
    const festive = date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 6);
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const neon = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const rnd = mulberry32(77);
    const k = 1024 / SPAN;
    const ground = canvasTexture(1024, 1024, (c) => {
      c.fillStyle = festive ? '#4d5c78' : '#2c3936';
      c.fillRect(0, 0, 1024, 1024);
      c.setTransform(k, 0, 0, k, 512, 512);
      const X = w / 2 + 150;
      const Z = d / 2 + 150;
      const streets: [number, number, number, number][] = [
        [-SPAN, Z, SPAN * 2, 110],
        [-SPAN, -Z - 110, SPAN * 2, 110],
        [X, -SPAN, 110, SPAN * 2],
        [-X - 110, -SPAN, 110, SPAN * 2],
      ];
      c.fillStyle = festive ? '#3f4a60' : '#4a4d58';
      for (const [x, y, a, b] of streets) c.fillRect(x - 22, y - 22, a + 44, b + 44);
      c.fillStyle = '#1d1c21';
      for (const s of streets) c.fillRect(...s);
      c.fillStyle = '#b99a2c';
      for (let i = -SPAN; i < SPAN; i += 60) {
        for (const y of [Z + 53, -Z - 57]) c.fillRect(i, y, 32, 5);
        for (const x of [X + 53, -X - 57]) c.fillRect(x, i, 5, 32);
      }
      // luz dos postes na calçada
      for (let i = -900; i <= 900; i += 180) {
        for (const [x, y] of [[i, Z - 40], [X - 40, i]]) {
          const g = c.createRadialGradient(x, y, 0, x, y, 95);
          g.addColorStop(0, 'rgba(255,226,150,0.55)');
          g.addColorStop(1, 'rgba(255,226,150,0)');
          c.fillStyle = g;
          c.fillRect(x - 95, y - 95, 190, 190);
        }
      }
      // longe, tudo some na noite
      c.setTransform(1, 0, 0, 1, 0, 0);
      const f = c.createRadialGradient(512, 512, 150, 512, 512, 505);
      f.addColorStop(0, 'rgba(25,25,32,0)');
      f.addColorStop(1, NIGHT);
      c.fillStyle = f;
      c.fillRect(0, 0, 1024, 1024);
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(SPAN, SPAN).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ground }));
    this.group.add(plane);

    // calçada do prédio, em degraus
    const b = new VoxelBuilder();
    const n = new VoxelBuilder();
    const step = hexOf(festive ? '#77829b' : '#6a6d7a');
    b.box(-w / 2 - 70, w / 2 + 70, 0, 5, -d / 2 - 70, d / 2 + 70, hexOf('#3a3a44'), step);
    b.box(-w / 2 - 30, w / 2 + 30, 5, 10, -d / 2 - 30, d / 2 + 30, hexOf('#2a2930'), hexOf('#4b4a56'));

    const leaf = hexOf(festive ? '#a3aec2' : '#38584a');
    const under = hexOf(festive ? '#5a6478' : '#263d35');
    const tree = (x: number, z: number) => {
      const s = 0.8 + rnd() * 0.5;
      b.box(x - 2, x + 2, 0, 22 * s, z - 2, z + 2, hexOf('#2b211d'));
      b.box(x - 13 * s, x + 13 * s, 20 * s, 34 * s, z - 13 * s, z + 13 * s, under, leaf);
      b.box(x - 9 * s, x + 9 * s, 34 * s, 43 * s, z - 9 * s, z + 9 * s, under, leaf);
      for (let i = 0; festive && i < 5; i++) n.box(x + (rnd() - 0.5) * 24 * s, x + (rnd() - 0.5) * 24 * s + 1.5, 24 * s, 24 * s + 1.5 + rnd() * 6, z + 13 * s, z + 13 * s + 1, hexOf('#ffe9a8'));
    };
    const lamp = (x: number, z: number) => {
      b.box(x - 1, x + 1, 0, 46, z - 1, z + 1, hexOf('#17161b'));
      n.box(x - 4, x + 4, 46, 50, z - 4, z + 4, hexOf('#ffe9b0'));
    };
    const X = w / 2 + 110;
    const Z = d / 2 + 110;
    for (let i = -900; i <= 900; i += 180) {
      lamp(i, Z);
      lamp(X, i);
      tree(i + 90, Z + 6);
      if (Math.abs(i + 90) < Z + 700) tree(X + 6, i + 90);
      tree(i + 40, Z + 220 + rnd() * 60);
    }

    // vizinhos: atrás e à esquerda, para não tapar a torre
    const lit = ['#e8c070', '#d9a860', '#9fc4d8', '#f0d490'].map(hexOf);
    const dark = hexOf('#2b2a33');
    const block = (x: number, z: number, bw: number, bd: number, h: number) => {
      const wall = hexOf(['#22212a', '#26242b', '#1e1f28'][Math.floor(rnd() * 3)]);
      b.box(x - bw / 2, x + bw / 2, 0, h, z - bd / 2, z + bd / 2, wall, hexOf(festive ? '#545d72' : '#33323c'));
      b.box(x - bw / 2 - 4, x + bw / 2 + 4, h - 10, h - 4, z - bd / 2 - 4, z + bd / 2 + 4, hexOf('#5b5a66'));
      for (let y = 34; y < h - 40; y += 46) {
        b.box(x - bw / 2 - 3, x + bw / 2 + 3, y - 14, y - 11, z - bd / 2 - 3, z + bd / 2 + 3, hexOf('#3c3b46'));
        for (let i = x - bw / 2 + 16; i < x + bw / 2 - 20; i += 27) {
          const on = rnd() < 0.42;
          (on ? n : b).box(i, i + 13, y, y + 26, z + bd / 2, z + bd / 2 + 0.6, on ? lit[Math.floor(rnd() * 4)] : dark);
        }
        for (let i = z - bd / 2 + 16; i < z + bd / 2 - 20; i += 27) {
          const on = rnd() < 0.42;
          (on ? n : b).box(x + bw / 2, x + bw / 2 + 0.6, y, y + 26, i, i + 13, on ? lit[Math.floor(rnd() * 4)] : dark);
        }
      }
    };
    const bx = w / 2 + 290;
    const bz = d / 2 + 290;
    block(-bx - 140, 40, 260, 330, 560);
    block(-bx - 180, 430, 300, 260, 360);
    block(-bx - 120, -bz - 60, 280, 280, 700);
    block(-190, -bz - 130, 330, 260, 480);
    block(190, -bz - 170, 280, 260, 620);
    block(bx + 60, -bz - 90, 330, 280, 420);
    block(bx + 420, -bz + 40, 260, 260, 540);
    this.group.add(new THREE.Mesh(b.build(), solid), new THREE.Mesh(n.build(), neon));
    // letreiro no alto do vizinho da esquerda
    const sign = canvasTexture(512, 96, (c) => {
      c.font = '700 74px "Pixelify Sans", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.fillText('NUVILANDIA', 256, 50, 500);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(220, 41), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
    plate.position.set(-190, 452, -bz + 5);
    this.group.add(plate);

    if (festive) {
      const pos = new Float32Array(900 * 3);
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] = (rnd() - 0.5) * 2200;
        pos[i + 1] = rnd() * 1300;
        pos[i + 2] = (rnd() - 0.5) * 2200;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: '#e8eefc', size: 2, sizeAttenuation: false, transparent: true, opacity: 0.7 }));
      this.group.add(this.snow);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.geometry) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
  }

  update(dt: number, t: number): void {
    if (!this.snow) return;
    const a = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    const p = a.array as Float32Array;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += Math.sin(t + i) * dt * 8;
      p[i + 1] -= dt * (26 + (i % 7) * 5);
      if (p[i + 1] < 0) p[i + 1] = 1300;
    }
    a.needsUpdate = true;
  }
}
