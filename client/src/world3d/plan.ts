// A empresa por dentro: o andar dela visto de cima, no formato do escritório 2D (corredor no meio, salas dos dois
// lados, jardim em volta), em 3D. Cada sala é um projeto, com a placa do nome, a cor de cada agente e quantos são.
import * as THREE from 'three';
import type { AgentStatus, RoomInfo } from '../../../shared/types';
import type { Floor } from '../companies';
import { makePlant, makeWindow } from './decor';
import { box, mat, shade } from './voxel';

const ROOM_W = 11;
const ROOM_D = 8.6;
const HALL = 4.2;
const WALL = 0.3;

const FLOOR_ON = mat('#ffe2b0', { emissive: '#ffb84d', emissiveIntensity: 0.12 });
const FLOOR_OFF = mat('#c9c3cf');

export interface PlanRoom {
  room: RoomInfo;
  cx: number;
  cz: number;
  seats: THREE.Vector3[];
  /** Para onde olha quem senta em cada cadeira (rotação em y). */
  facings: number[];
  screens: THREE.Mesh[];
  /** Lugares em pé dos subagentes, no espaço livre da sala. */
  spots: THREE.Vector3[];
  /** Acende a sala quando tem alguém trabalhando e atualiza a placa. */
  setAgents(statuses: AgentStatus[]): void;
}

export interface Plan {
  group: THREE.Group;
  rooms: PlanRoom[];
  width: number;
  depth: number;
}

export function buildPlan(f: Floor, seatsLit: string): Plan {
  const group = new THREE.Group();
  const topCount = Math.max(1, Math.ceil(f.rooms.length / 2));
  const cols = Math.max(2, topCount);
  const width = cols * ROOM_W;
  const depth = ROOM_D * 2 + HALL;
  const x0 = -width / 2;
  const rooms: PlanRoom[] = [];

  hall(group, width);
  for (let c = 0; c < cols; c++) {
    const cx = x0 + ROOM_W * (c + 0.5);
    for (const bottom of [false, true]) {
      const cz = (bottom ? 1 : -1) * (HALL / 2 + ROOM_D / 2);
      const room = f.rooms[bottom ? topCount + c : c < topCount ? c : f.rooms.length];
      if (room) rooms.push(planRoom(group, room, f.color, cx, cz, bottom, seatsLit));
      else patio(group, cx, cz);
    }
  }
  garden(group, width, depth);
  return { group, rooms, width, depth };
}

function planRoom(g: THREE.Group, room: RoomInfo, color: string, cx: number, cz: number, bottom: boolean, seatsLit: string): PlanRoom {
  const flat = { shadow: false };
  const back = cz - ROOM_D / 2;
  const front = cz + ROOM_D / 2;
  const wall = mat(shade(color, 0.5));
  const cap = mat('#3a4a78');
  const white = mat('#ffffff');

  const floor = box(ROOM_W, 0.12, ROOM_D, cx, 0, cz, FLOOR_OFF, flat);
  floor.userData.live = true;
  g.add(floor);

  // parede do fundo (na fileira de baixo ela dá para o corredor e tem a porta), laterais baixas e mureta na frente
  const H = bottom ? 1.9 : 2.7;
  const door = 1.8;
  const strip = (x: number, w: number, z: number, h: number) => {
    g.add(box(w, h, WALL, x, 0, z, wall));
    g.add(box(w, 0.14, WALL + 0.08, x, h, z, cap, flat));
  };
  const half = (ROOM_W - door) / 2;
  const split = (z: number, h: number) => {
    strip(cx - (door + half) / 2, half, z, h);
    strip(cx + (door + half) / 2, half, z, h);
  };
  if (bottom) {
    split(back + WALL / 2, H);
    strip(cx, ROOM_W, front - WALL / 2, 0.6);
  } else {
    strip(cx, ROOM_W, back + WALL / 2, H);
    split(front - WALL / 2, 0.6);
  }
  for (const sx of [-1, 1]) {
    g.add(box(WALL, 1.3, ROOM_D, cx + (sx * (ROOM_W - WALL)) / 2, 0, cz, wall));
    g.add(box(WALL + 0.06, 0.14, ROOM_D, cx + (sx * (ROOM_W - WALL)) / 2, 1.3, cz, cap, flat));
  }
  g.add(box(1.7, 0.06, 0.9, cx, 0.12, bottom ? back + 0.9 : front - 0.9, mat(shade(color, -0.1)), flat));

  // o lado das mesas varia de sala para sala
  const side = room.seed % 2 ? 1 : -1;
  const wx = cx + side * 1.75;
  const lx = cx - side * 3.35;
  const wz = cz + 0.35;

  // parede do fundo: estante, janela ou quadro
  shelf(g, cx + side * 4.1, back + 0.55, room.seed);
  if (!bottom) {
    makeWindow(g, cx + side * 1.2, 1, back + 0.3);
    makeWindow(g, lx, 1, back + 0.3);
  } else {
    g.add(box(2.1, 1.1, 0.1, lx, 0.65, back + 0.36, white, flat));
    for (const [k, c] of ['#ff7a8a', '#7fd4ff', '#ffd66e'].entries()) g.add(box(0.34, 0.34, 0.05, lx - 0.55 + k * 0.55, 1, back + 0.43, mat(c), flat));
  }

  // bloco de 6 lugares: três de cada lado da mesa
  g.add(box(6.6, 0.05, 5.4, wx, 0.11, wz, mat(shade(color, 0.1)), flat));
  g.add(box(6.1, 0.05, 4.9, wx, 0.13, wz, mat(shade(color, 0.4)), flat));
  g.add(box(5.9, 0.12, 1.9, wx, 0.72, wz, white));
  for (const x of [-2.6, 0, 2.6]) g.add(box(0.2, 0.62, 1.6, wx + x, 0.12, wz, mat('#e3a35f')));
  g.add(box(5.9, 0.22, 0.08, wx, 0.84, wz, mat(shade(color, 0.2)), flat));
  const seats: THREE.Vector3[] = [];
  const facings: number[] = [];
  const screens: THREE.Mesh[] = [];
  const chair = mat(color);
  for (let s = 0; s < 6; s++) {
    const north = s < 3;
    const d = north ? -1 : 1;
    // começa pelo meio: uma pessoa só fica no centro da mesa
    const x = wx + [0, -1.95, 1.95][s % 3];
    const z = wz + d * 1.5;
    g.add(box(0.85, 0.14, 0.75, x, 0.44, z, chair));
    g.add(box(0.85, north ? 0.8 : 0.5, 0.16, x, 0.52, z + d * 0.4, chair));
    g.add(box(0.14, 0.34, 0.14, x, 0.12, z, cap));
    g.add(box(0.75, 0.05, 0.36, x, 0.84, wz + d * 0.62, mat('#cdd6ea'), flat));
    const screen = box(0.85, 0.42, 0.07, x, 0.86, wz + d * 0.36, SCREEN_OFF, flat);
    screen.rotation.x = -d * 0.2;
    screen.userData.live = true;
    g.add(screen);
    screens.push(screen);
    seats.push(new THREE.Vector3(x, 0.16, z));
    facings.push(north ? 0 : Math.PI);
  }

  // o outro lado da sala: estar ou mesa de reunião
  if (room.seed % 3 !== 0) {
    g.add(box(3, 0.05, 3.6, lx, 0.12, wz, mat(shade(color, 0.55)), flat));
    for (const sz of [-1, 1]) {
      const c = '#9b7be0';
      g.add(box(2.4, 0.45, 0.9, lx, 0.14, wz + sz * 1.45, mat(c)));
      g.add(box(2.4, sz < 0 ? 0.95 : 0.6, 0.3, lx, 0.14, wz + sz * 1.95, mat(shade(c, -0.1))));
    }
    g.add(box(1.8, 0.42, 0.9, lx, 0.14, wz, mat('#b9794a')));
    g.add(box(0.3, 0.2, 0.3, lx + 0.4, 0.56, wz, mat('#ffd66e')));
  } else {
    g.add(box(2.2, 0.14, 3, lx, 0.8, wz, white));
    g.add(box(0.8, 0.7, 1.6, lx, 0.12, wz, mat('#e3a35f')));
    for (const [sx, sz] of [[0, -2], [0, 2], [-1.4, 0], [1.4, 0]] as const) g.add(box(0.7, 0.5, 0.7, lx + sx * 0.95, 0.12, wz + sz, mat('#6fb7ff')));
  }
  for (const [k, c] of ['#ff9f6e', '#f28fb8'].entries()) g.add(box(0.75, 0.42, 0.75, lx - 0.6 + k * 1.05, 0.12, front - 1, mat(c)));
  makePlant(g, cx - side * 4.8, 0.1, back + 0.95, 0.85);
  makePlant(g, cx + side * 4.75, 0.1, front - 0.95, 0.8);

  // placa do projeto, em cima da sala
  let sprite: THREE.Sprite | null = null;
  let key = '';
  const setAgents = (st: AgentStatus[]) => {
    const busy = st.some((s) => s === 'working' || s === 'shell' || s === 'waiting');
    floor.material = busy ? FLOOR_ON : FLOOR_OFF;
    const k = st.join();
    if (sprite && k === key) return;
    key = k;
    if (sprite) dropHeader(sprite);
    sprite = header(room.name, st, busy ? seatsLit : color);
    sprite.position.set(cx, H + 1, back + 0.2);
    g.add(sprite);
  };
  // subagentes: na frente das mesas, entre as mesas e o estar, e atrás
  const spots = [
    ...[-0.6, 0.6, -1.8, 1.8, -2.9, 2.9].map((x) => new THREE.Vector3(wx + x, 0.14, front - 0.95)),
    ...[-1.2, 0, 1.2].map((z) => new THREE.Vector3(cx - side * 1.55, 0.14, wz + z)),
  ];
  return { room, cx, cz, seats, facings, screens, spots, setAgents };
}

const SCREEN_OFF = mat('#2b3150');

const DOT: Partial<Record<AgentStatus, string>> = { working: '#5fdc8b', shell: '#5fdc8b', waiting: '#ffb02e', idle: '#9aa3c7' };

function dropHeader(s: THREE.Sprite): void {
  s.removeFromParent();
  s.material.map?.dispose();
  s.material.dispose();
}

/** Placa "nome ● ● 2", como a do escritório 2D: uma bolinha por agente (até 4) e o total. */
function header(name: string, st: AgentStatus[], accent: string): THREE.Sprite {
  const px = 52;
  const font = `700 ${px}px "Pixelify Sans", system-ui, sans-serif`;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  c.font = font;
  let text = name;
  while (c.measureText(text).width > 620 && text.length > 4) text = `${text.replace(/…$/, '').slice(0, -1)}…`;
  const tw = c.measureText(text).width;
  const dots = st.slice(0, 4);
  const n = String(st.length);
  const nw = st.length ? c.measureText(n).width + 34 : 0;
  const w = Math.ceil(44 + tw + (dots.length ? 18 + dots.length * 30 : 0) + (nw ? nw + 14 : 0) + 24);
  const hh = 92;
  canvas.width = w;
  canvas.height = hh;
  c.font = font;
  c.textBaseline = 'middle';
  c.fillStyle = '#13173a';
  c.beginPath();
  c.roundRect(0, 0, w, hh, 18);
  c.fill();
  c.fillStyle = accent;
  c.beginPath();
  c.roundRect(0, 0, 16, hh, [18, 0, 0, 18]);
  c.fill();
  c.fillStyle = st.length ? '#ffffff' : '#b9c1e2';
  c.fillText(text, 38, hh / 2 + 3);
  let x = 38 + tw + 32;
  for (const s of dots) {
    c.fillStyle = DOT[s] ?? '#9aa3c7';
    c.beginPath();
    c.arc(x, hh / 2, 11, 0, Math.PI * 2);
    c.fill();
    x += 30;
  }
  if (nw) {
    c.fillStyle = '#3a4270';
    c.beginPath();
    c.roundRect(x - 8, 16, nw, hh - 32, 16);
    c.fill();
    c.fillStyle = '#ffffff';
    c.fillText(n, x + 9, hh / 2 + 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const height = Math.min(1.15, (ROOM_W - 0.6) / (w / hh));
  s.scale.set((height * w) / hh, height, 1);
  s.renderOrder = 9;
  return s;
}

function shelf(g: THREE.Group, x: number, z: number, seed: number): void {
  const flat = { shadow: false };
  g.add(box(1.6, 1.8, 0.55, x, 0.1, z, mat('#b9794a')));
  const books = ['#ff7a8a', '#ffd66e', '#7fd4ff', '#8fe3a8', '#b79cff', '#ff9f6e'];
  for (let r = 0; r < 2; r++) {
    g.add(box(1.4, 0.66, 0.06, x, 0.24 + r * 0.8, z + 0.27, mat('#7d4d2c'), flat));
    for (let b = 0; b < 5; b++) g.add(box(0.2, 0.42 + ((seed >> (b + r)) & 1) * 0.12, 0.2, x - 0.5 + b * 0.25, 0.26 + r * 0.8, z + 0.29, mat(books[(b + r * 2 + (seed % 6)) % 6]), flat));
  }
}

function hall(g: THREE.Group, w: number): void {
  const flat = { shadow: false };
  g.add(box(w, 0.1, HALL, 0, 0, 0, mat('#f6ead2'), flat));
  for (let x = -w / 2 + ROOM_W / 2, k = 0; x < w / 2; x += ROOM_W, k++) {
    g.add(box(8, 0.06, 1.3, x, 0.09, 0.15, mat('#8b9cc4'), flat));
    g.add(box(7.5, 0.06, 0.9, x, 0.11, 0.15, mat('#a9b8da'), flat));
    // banco e planta, ou bebedouro
    if (k % 2 === 0) {
      g.add(box(2, 0.14, 0.6, x + 3.4, 0.5, -1.55, mat('#c98a4e')));
      g.add(box(2, 0.5, 0.12, x + 3.4, 0.62, -1.85, mat('#c98a4e')));
      for (const sx of [-0.8, 0.8]) g.add(box(0.14, 0.4, 0.5, x + 3.4 + sx, 0.1, -1.55, mat('#3a4a78')));
      makePlant(g, x + 5, 0.1, -1.5, 0.75);
    } else {
      g.add(box(0.6, 0.9, 0.55, x + 3.6, 0.1, -1.6, mat('#ffffff')));
      g.add(box(0.46, 0.6, 0.46, x + 3.6, 1, -1.6, mat('#7fd4ff')));
      makePlant(g, x + 4.6, 0.1, -1.55, 0.6);
    }
  }
}

/** Vaga sem projeto: um pátio com mesa e guarda-sol. */
function patio(g: THREE.Group, cx: number, cz: number): void {
  g.add(box(6.6, 0.1, 5, cx, 0, cz, mat('#e9c79a'), { shadow: false }));
  for (const [sx, c] of [[-1.5, '#ff7a8a'], [1.5, '#7fd4ff']] as const) {
    g.add(box(1.3, 0.12, 1.3, cx + sx, 0.75, cz, mat('#ffffff')));
    g.add(box(0.14, 2.3, 0.14, cx + sx, 0.1, cz, mat('#ffffff')));
    g.add(box(2.1, 0.2, 2.1, cx + sx, 2.3, cz, mat(c)));
    g.add(box(1.2, 0.2, 1.2, cx + sx, 2.48, cz, mat('#ffffff')));
    for (const sz of [-1.2, 1.2]) g.add(box(0.6, 0.45, 0.6, cx + sx, 0.1, cz + sz, mat('#c98a4e')));
  }
  tree(g, cx - 4.4, cz + 2.6, 1);
  tree(g, cx + 4.4, cz - 2.4, 0.85);
}

function tree(g: THREE.Group, x: number, z: number, s: number): void {
  g.add(box(0.4 * s, 1.1 * s, 0.4 * s, x, 0, z, mat('#a8683a')));
  g.add(box(1.8 * s, 1.1 * s, 1.8 * s, x, 0.9 * s, z, mat('#3fae6a')));
  g.add(box(1.3 * s, 0.9 * s, 1.3 * s, x + 0.1, 1.9 * s, z, mat('#5cc480')));
  g.add(box(0.7 * s, 0.6 * s, 0.7 * s, x, 2.7 * s, z, mat('#8be0a0')));
}

/** Gramado em volta, com árvores, postes e o caminho na frente. */
function garden(g: THREE.Group, w: number, d: number): void {
  const flat = { shadow: false };
  const gw = w + 9;
  const gd = d + 9;
  g.add(box(gw, 0.5, gd, 0, -0.52, 0, mat('#8fd98a'), flat));
  g.add(box(gw + 0.6, 0.7, gd + 0.6, 0, -1.2, 0, mat('#c98f5f'), flat));
  g.add(box(gw, 0.05, 1.5, 0, -0.01, d / 2 + 2.6, mat('#d9d3f2'), flat));
  g.add(box(2.4, 0.05, 2, 0, -0.01, d / 2 + 1, mat('#d9d3f2'), flat));
  for (let x = -gw / 2 + 2, k = 0; x < gw / 2 - 1; x += 4.4, k++) tree(g, x, -d / 2 - 2.7 + (k % 2) * 0.5, 0.85 + (k % 3) * 0.12);
  for (let x = -w / 2 + 2; x < w / 2; x += 8) {
    g.add(box(0.16, 2, 0.16, x, 0, d / 2 + 1.2, mat('#3a4a78')));
    g.add(box(0.5, 0.5, 0.5, x, 1.9, d / 2 + 1.2, mat('#ffe9a8', { emissive: '#ffd66e', emissiveIntensity: 0.7 })));
    g.add(box(2.4, 0.5, 0.6, x + 3.6, 0, d / 2 + 0.9, mat('#3fae6a')));
  }
  for (const sx of [-1, 1]) for (const z of [-d / 4, d / 4]) tree(g, sx * (w / 2 + 2.6), z, 0.95);
}
