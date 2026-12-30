// Prédio 3D do Nuvilandia (botão 3D na barra): cada empresa é um andar, cada projeto uma sala e cada agente um
// personagem de cubos na mesa dele. Duas vistas: o prédio todo e uma empresa só, por dentro (plan.ts). O prédio fica em cima de uma nuvem, como na logo. Carregado só na primeira vez
// que a vista 3D abre (quem não usa não baixa o three.js).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tr } from '../../../shared/i18n';
import type { AgentInfo, OfficeSnapshot, RoomInfo } from '../../../shared/types';
import { appearanceFromSeed } from '../art/character/appearance';
import { floorsFor, loadCompanies, onCompaniesChange, type Floor } from '../companies';
import type { OfficeStore } from '../net/store';
import type { Selection } from '../world/api';
import { decorate, makePlant, makeWindow } from './decor';
import { buildPlan, type PlanRoom } from './plan';
import { box, disposeTree, geo, label, mat, mergeStatic, plate, shade, VoxelPerson, type Pose } from './voxel';

const CELL_W = 9;
const CELL_D = 6.6;
const FLOOR_H = 4.4;
const SLAB = 0.4;
/** Faixa colorida na fachada, com a placa da empresa. */
const BAND = 0.85;
const CORRIDOR = 0.6;
const SEATS_PER_ROW = 3;

export interface FloorSummary {
  id: string;
  name: string;
  color: string;
  agents: number;
  waiting: number;
  /** 1 = primeiro andar (o térreo é a recepção). */
  level: number;
}

export interface Building3D {
  show(): void;
  hide(): void;
  setSelection(sel: Selection, focus?: boolean): void;
  /** Entra na empresa (mostra só ela, por dentro) ou volta ao prédio todo (null). */
  enter(id: string | null): void;
  /** A empresa que está aberta, ou null no prédio todo. */
  inside(): string | null;
  overview(): void;
  zoomBy(f: number): void;
  floors(): FloorSummary[];
  onFloors(cb: (f: FloorSummary[]) => void): void;
}

export interface Building3DOptions {
  canvas: HTMLCanvasElement;
  store: OfficeStore;
  onPick(sel: Selection): void;
  showNames(): boolean;
  hidden(id: string): boolean;
  /** Quanto da tela a interface cobre de cada lado (px). */
  insets(): { left: number; top: number; right: number; bottom: number };
}

interface AgentView {
  person: VoxelPerson;
  tag: THREE.Sprite | null;
  tagText: string;
  bubble: THREE.Sprite | null;
  target: THREE.Vector3;
  seen: number;
}

interface RoomSlot {
  room: RoomInfo;
  level: number;
  /** Centro da sala. */
  cx: number;
  cz: number;
  seats: THREE.Vector3[];
  screens: THREE.Mesh[];
  /** Só na vista de uma empresa. */
  plan?: PlanRoom;
}

const SCREEN = {
  working: mat('#7fd4ff', { emissive: '#4fb8ff', emissiveIntensity: 1.2 }),
  waiting: mat('#ffd66e', { emissive: '#ffb02e', emissiveIntensity: 1.3 }),
  shell: mat('#8fe3a8', { emissive: '#3fd07a', emissiveIntensity: 1.1 }),
  off: mat('#2b3150'),
};

export function createBuilding3D(o: Building3DOptions): Building3D {
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 1200);
  const controls = new OrbitControls(camera, o.canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 5;
  controls.maxDistance = 500;
  controls.screenSpacePanning = true;

  const hemi = new THREE.HemisphereLight('#dff3ff', '#cfdcf5', 2.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const building = new THREE.Group();
  const agentsLayer = new THREE.Group();
  scene.add(building, agentsLayer);
  const sky = makeSky();
  scene.add(sky.group);

  let floors: Floor[] = [];
  let summary: FloorSummary[] = [];
  let layoutKey = '';
  let width = 0;
  let depth = 0;
  let height = 0;
  const rooms = new Map<string, RoomSlot>();
  const seatCount = new Map<string, number>();
  const views = new Map<string, AgentView>();
  const floorsCbs: ((f: FloorSummary[]) => void)[] = [];
  let selection: Selection = null;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), new THREE.MeshBasicMaterial({ color: '#ffd66e', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  let running = false;
  let raf = 0;
  let last = 0;
  let t = 0;
  let fly: { t: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null = null;
  /** O que a câmera já enquadrou: '' = prédio, id = empresa, null = nada ainda. */
  let framed: string | null = null;
  let floorCount = 0;
  /** Empresa aberta (vista por dentro); null = prédio todo. */
  let insideId: string | null = null;
  /** A cena acabou de ser refeita: os personagens vão direto ao lugar, sem deslizar. */
  let snapAgents = false;

  // ------------------------------------------------------------------ estrutura (andares e salas)

  function rebuild(snap: OfficeSnapshot): void {
    floors = floorsFor(snap.rooms, loadCompanies(), tr('Outros'));
    if (insideId && !floors.some((f) => f.id === insideId)) insideId = null;
    const only = floors.find((f) => f.id === insideId);
    seatCount.clear();
    for (const a of snap.agents) if (a.kind === 'main' && visible(a)) seatCount.set(a.roomId, (seatCount.get(a.roomId) ?? 0) + 1);
    const seatsOf = (id: string) => Math.min(SEATS_PER_ROW * 2, Math.max(2, seatCount.get(id) ?? 0));
    const key = only
      ? `dentro:${only.id}:${only.color}:${only.rooms.map((r) => `${r.id}=${r.name}`).join(',')}`
      : floors.map((f) => `${f.id}:${f.name}:${f.color}:${f.rooms.map((r) => `${r.id}#${seatsOf(r.id)}`).join(',')}`).join('|');
    if (key === layoutKey) return;
    layoutKey = key;
    snapAgents = true;
    disposeTree(building);
    building.clear();
    rooms.clear();
    if (only) {
      const plan = buildPlan(only, '#5fdc8b');
      width = plan.width;
      depth = plan.depth;
      height = 3;
      mergeStatic(plan.group);
      const cloud = makeCloud(width + 8, depth + 8);
      cloud.position.y = -1.2;
      building.add(plan.group, cloud);
      for (const r of plan.rooms) rooms.set(r.room.id, { room: r.room, level: 0, cx: r.cx, cz: r.cz, seats: r.seats, screens: r.screens, plan: r });
      light(width * 0.25 + 8, 34, 26);
      if (framed !== only.id) {
        framed = only.id;
        overview(true);
        // entra um pouco de longe, para a troca de vista ficar clara
        const end = camera.position.clone();
        camera.position.sub(controls.target).multiplyScalar(1.35).add(controls.target);
        flyTo(end, controls.target.clone());
      }
      return;
    }

    const maxRooms = Math.max(3, ...floors.map((f) => f.rooms.length));
    const rows = maxRooms > 4 ? 2 : 1;
    const cols = Math.max(3, Math.ceil(maxRooms / rows));
    width = cols * CELL_W + 2;
    depth = rows * CELL_D + CORRIDOR + 1;
    height = (floors.length + 1) * FLOOR_H + SLAB;

    building.add(makeCloud(width, depth));
    const lobby = new THREE.Group();
    shell(lobby, 0, '#ffd66e', 0);
    furnishLobby(lobby, width, depth);
    building.add(lobby);
    floors.forEach((f, i) => buildFloor(f, i, rows, cols));
    building.add(makeRoof(width, depth, (floors.length + 1) * FLOOR_H));
    mergeStatic(building);

    light(width * 0.5 + 12, height * 0.7 + 26, depth + 48);
    if (framed !== '') overview(true);
    else if (floors.length !== floorCount) overview();
    framed = '';
    floorCount = floors.length;
  }

  /** Sol e sombra cobrindo a cena toda. */
  function light(x: number, y: number, z: number): void {
    const span = Math.max(width, height, depth) * 0.9;
    sun.position.set(x, y, z);
    sun.target.position.set(0, height / 3, 0);
    const sc = sun.shadow.camera;
    sc.left = -span;
    sc.right = span;
    sc.top = span;
    sc.bottom = -span;
    sc.near = 1;
    sc.far = height + 160;
    sc.updateProjectionMatrix();
  }

  /** Andar aberto na frente, como casa de boneca: piso de madeira, parede na cor da empresa e a faixa com o nome. */
  function buildFloor(f: Floor, i: number, rows: number, cols: number): void {
    const level = i + 1;
    const y0 = level * FLOOR_H;
    const g = new THREE.Group();
    shell(g, y0, f.color, level);
    const sign = plate(f.name, 0.95, Math.min(width * 0.6, 14), { bg: '#13173a', fg: '#ffffff', accent: f.color });
    sign.position.set(0, y0 - BAND / 2, depth / 2 + 0.16);
    g.add(sign);
    for (let k = 0; k < rows * cols; k++) {
      const cx = -width / 2 + 1 + CELL_W * ((k % cols) + 0.5);
      const cz = -depth / 2 + 0.4 + CELL_D * (Math.floor(k / cols) + 0.5);
      const room = f.rooms[k];
      if (room) g.add(buildRoom(room, f, level, cx, cz, y0, k < cols));
      else g.add(decorate(k + level, f.color, cx, y0, cz));
    }
    building.add(g);
  }

  function shell(g: THREE.Group, y0: number, color: string, level: number): void {
    const wall = shade(color, 0.5);
    const inner = FLOOR_H - SLAB;
    g.add(box(width, SLAB, depth, 0, y0 - SLAB, 0, mat('#fff6e8'), { shadow: false }));
    // tábuas do piso
    const plank = 1.1;
    const n = Math.floor(depth / plank);
    for (let k = 0; k < n; k++) g.add(box(width - 0.3, 0.04, depth / n - 0.03, 0, y0, -depth / 2 + (k + 0.5) * (depth / n), mat(k % 2 ? '#f3c78f' : '#eebc7f'), { shadow: false }));
    g.add(box(width + 0.3, BAND, 0.3, 0, y0 - BAND, depth / 2, mat(color), { shadow: false }));
    g.add(box(width, inner, 0.3, 0, y0, -depth / 2 + 0.15, mat(wall), { shadow: false }));
    g.add(box(width - 0.3, 0.9, 0.08, 0, y0, -depth / 2 + 0.33, mat('#ffffff'), { shadow: false }));
    g.add(box(0.3, inner, depth, -width / 2 + 0.15, y0, 0, mat(wall), { shadow: false }));
    // do lado da câmera, só uma mureta: dá para ver dentro
    g.add(box(0.3, 0.9, depth, width / 2 - 0.15, y0, 0, mat('#ffffff'), { shadow: false }));
    for (const z of [-depth / 2 + 0.2, depth / 2 - 0.2]) g.add(box(0.4, inner, 0.4, width / 2 - 0.2, y0, z, mat('#ffffff')));
    g.add(box(0.4, inner, 0.4, -width / 2 + 0.2, y0, depth / 2 - 0.2, mat('#ffffff')));
    const num = plate(level ? `${level}º` : tr('Térreo'), 0.6, 3, { bg: '#ffffff', fg: '#13173a' });
    num.position.set(-width / 2 + 1.6, y0 - BAND / 2, depth / 2 + 0.17);
    g.add(num);
  }

  function buildRoom(room: RoomInfo, f: Floor, level: number, cx: number, cz: number, y0: number, atWall: boolean): THREE.Group {
    const g = new THREE.Group();
    const back = cz - CELL_D / 2;
    g.add(box(CELL_W - 1.4, 0.05, CELL_D - 1.3, cx, y0 + 0.04, cz + 0.2, mat(shade(f.color, 0.15)), { shadow: false }));
    g.add(box(CELL_W - 1.9, 0.05, CELL_D - 1.8, cx, y0 + 0.06, cz + 0.2, mat(shade(f.color, 0.42)), { shadow: false }));
    // divisória baixa com floreira
    g.add(box(0.2, 0.9, CELL_D - 2, cx + CELL_W / 2, y0, cz - 0.6, mat('#ffffff')));
    g.add(box(0.34, 0.24, CELL_D - 2.2, cx + CELL_W / 2, y0 + 0.88, cz - 0.6, mat('#5cc480')));
    const tag = plate(room.name, 0.62, CELL_W - 2.5, { bg: '#13173a', fg: '#ffffff', accent: f.color });
    if (atWall) {
      tag.position.set(cx, y0 + 3.35, back + 0.35);
      for (const sx of [-1, 1]) makeWindow(g, cx + sx * 1.35, y0 + 1.5, back + 0.24);
      // estante e luminárias
      const sx = room.seed % 2 ? 1 : -1;
      g.add(box(1.5, 2.3, 0.5, cx + sx * 3.4, y0, back + 0.6, mat('#b9794a')));
      const books = ['#ff7a8a', '#ffd66e', '#7fd4ff', '#8fe3a8', '#b79cff', '#ff9f6e'];
      for (let r = 0; r < 3; r++) {
        g.add(box(1.3, 0.56, 0.06, cx + sx * 3.4, y0 + 0.14 + r * 0.7, back + 0.84, mat('#7d4d2c'), { shadow: false }));
        for (let b = 0; b < 5; b++) g.add(box(0.18, 0.34 + ((room.seed >> (b + r)) & 1) * 0.12, 0.2, cx + sx * 3.4 - 0.48 + b * 0.24, y0 + 0.16 + r * 0.7, back + 0.86, mat(books[(b + r * 2 + (room.seed % 6)) % 6]), { shadow: false }));
      }
      makePlant(g, cx - sx * 3.6, y0, back + 0.9, 1);
    } else {
      tag.position.set(cx, y0 + 1.5, back + 0.1);
      makePlant(g, cx - 3.6, y0, back + 0.9, 0.8);
    }
    g.add(tag);
    const seats: THREE.Vector3[] = [];
    const screens: THREE.Mesh[] = [];
    const n = Math.min(SEATS_PER_ROW * 2, Math.max(2, seatCount.get(room.id) ?? 0));
    const perRow = Math.min(SEATS_PER_ROW, n);
    const chair = mat(f.color);
    for (let s = 0; s < n; s++) {
      const sr = Math.floor(s / perRow);
      const x = cx + ((s % perRow) - (perRow - 1) / 2) * 2.7 + sr * 0.6;
      const z = cz + (n > perRow ? -1.5 : -0.5) + sr * 2.6;
      // mesa na frente do personagem, com notebook baixo: o rosto fica à vista
      g.add(box(1.9, 0.12, 0.95, x, y0 + 0.72, z + 0.95, mat('#ffffff')));
      for (const lx of [-0.8, 0.8]) g.add(box(0.14, 0.72, 0.75, x + lx, y0, z + 0.95, mat('#e3a35f')));
      g.add(box(0.8, 0.05, 0.42, x, y0 + 0.84, z + 0.85, mat('#cdd6ea'), { shadow: false }));
      const screen = box(0.8, 0.4, 0.07, x, y0 + 0.86, z + 1.1, SCREEN.off, { shadow: false });
      screen.rotation.x = 0.25;
      screen.userData.live = true;
      g.add(screen);
      screens.push(screen);
      g.add(box(0.18, 0.2, 0.18, x + 0.68, y0 + 0.84, z + 1.05, mat(s % 2 ? '#ff7a8a' : '#ffd66e')));
      // cadeira
      g.add(box(0.85, 0.14, 0.75, x, y0 + 0.36, z - 0.05, chair));
      g.add(box(0.85, 0.85, 0.16, x, y0 + 0.45, z - 0.45, chair));
      g.add(box(0.14, 0.36, 0.14, x, y0, z, mat('#3a4a78')));
      seats.push(new THREE.Vector3(x, y0 + 0.08, z));
    }
    rooms.set(room.id, { room, level, cx, cz, seats, screens });
    return g;
  }

  // ------------------------------------------------------------------ agentes

  function sync(snap: OfficeSnapshot): void {
    rebuild(snap);
    const stamp = performance.now();
    const bySeat = new Map<string, number>();
    const mains = snap.agents.filter((a) => a.kind === 'main' && visible(a));
    const subs = snap.agents.filter((a) => a.kind === 'sub' && visible(a));
    const seatOf = new Map<string, THREE.Vector3>();
    for (const room of rooms.values()) room.screens.forEach((s) => (s.material = SCREEN.off));
    for (const a of [...mains].sort((x, y) => x.startedAt - y.startedAt)) {
      const room = rooms.get(a.roomId);
      if (!room) continue;
      const n = bySeat.get(a.roomId) ?? 0;
      bySeat.set(a.roomId, n + 1);
      const seat = room.seats[n % room.seats.length].clone();
      if (n >= room.seats.length) seat.z += 2.4;
      seatOf.set(a.id, seat);
      if (n < room.screens.length) room.screens[n].material = screenFor(a);
      const pose = n < room.seats.length ? poseFor(a, true) : 'standing';
      // quem precisa de você sobe na cadeira e acena
      place(a, pose === 'waving' ? seat.clone().add(new THREE.Vector3(0, 0.42, 0)) : seat, stamp, pose, 1.12, pose === 'typing' || pose === 'resting' ? (room.plan?.facings[n] ?? 0) : 0);
    }
    const subCount = new Map<string, number>();
    const spotCount = new Map<string, number>();
    for (const a of subs) {
      const parent = a.parentId ? seatOf.get(a.parentId) : undefined;
      const room = rooms.get(a.roomId);
      if (room?.plan) {
        const n = spotCount.get(a.roomId) ?? 0;
        spotCount.set(a.roomId, n + 1);
        const spots = room.plan.spots;
        const pos = spots[n % spots.length].clone();
        pos.z -= Math.floor(n / spots.length) * 0.5;
        place(a, pos, stamp, a.status === 'waiting' ? 'waving' : 'standing', 0.72, 0);
        continue;
      }
      const base = parent ?? room?.seats[0];
      if (!base) continue;
      const k = subCount.get(a.parentId ?? a.roomId) ?? 0;
      subCount.set(a.parentId ?? a.roomId, k + 1);
      const pos = base.clone().add(new THREE.Vector3(1.35 * (k % 4 < 2 ? 1 : -1), 0, 0.3 + (k % 2) * 1.2 + Math.floor(k / 4) * 0.8));
      place(a, pos, stamp, a.status === 'waiting' ? 'waving' : 'standing', 0.72, 0);
    }
    for (const [id, v] of views) {
      if (v.seen !== stamp) {
        agentsLayer.remove(v.person.root);
        for (const s of [v.tag, v.bubble]) if (s) dropSprite(s);
        views.delete(id);
      }
    }
    snapAgents = false;
    for (const r of rooms.values()) r.plan?.setAgents(snap.agents.filter((a) => a.roomId === r.room.id && visible(a)).map((a) => a.status));
    updateSummary(snap);
    applySelection(false);
  }

  function visible(a: AgentInfo): boolean {
    return a.status !== 'offline' && a.status !== 'done' && !o.hidden(a.id);
  }

  function poseFor(a: AgentInfo, seated: boolean): Pose {
    if (a.status === 'waiting') return 'waving';
    if (a.status === 'working' || a.status === 'shell') return seated ? 'typing' : 'standing';
    return seated ? 'resting' : 'standing';
  }

  function screenFor(a: AgentInfo): THREE.Material {
    if (a.status === 'waiting') return SCREEN.waiting;
    if (a.status === 'shell') return SCREEN.shell;
    if (a.status === 'working') return SCREEN.working;
    return SCREEN.off;
  }

  function place(a: AgentInfo, pos: THREE.Vector3, stamp: number, pose: Pose, scale: number, facing: number): void {
    let v = views.get(a.id);
    if (!v) {
      const ap = appearanceFromSeed(a.seed, { look: a.look, sub: a.kind === 'sub', parts: a.parts });
      const person = new VoxelPerson({
        skin: ap.skin,
        hair: ap.hair,
        hairStyle: ap.hairStyle,
        eyes: ap.eyes,
        top: ap.top,
        topAccent: ap.topAccent,
        bottom: ap.bottom,
        shoes: ap.shoes,
        accessory: ap.accessory,
        accessoryColor: ap.accessoryColor,
        look: a.look,
      });
      for (const p of person.pickables) p.userData.agentId = a.id;
      person.root.position.copy(pos);
      agentsLayer.add(person.root);
      v = { person, tag: null, tagText: '', bubble: null, target: pos.clone(), seen: stamp };
      views.set(a.id, v);
    }
    v.seen = stamp;
    v.target.copy(pos);
    if (snapAgents) v.person.root.position.copy(pos);
    v.person.root.rotation.y = facing;
    v.person.pose = pose;
    v.person.root.scale.setScalar(scale);
    // etiqueta com o nome: quando ligada nas opções, no selecionado ou em quem precisa de você
    const wantTag = (o.showNames() && a.kind === 'main') || a.status === 'waiting' || (selection?.type === 'agent' && selection.id === a.id);
    const text = a.name;
    if (wantTag && (!v.tag || v.tagText !== text)) {
      if (v.tag) dropSprite(v.tag);
      v.tag = label(text, 0.48, { bg: 'rgba(19,23,58,0.85)', fg: '#ffffff' });
      v.tagText = text;
      agentsLayer.add(v.tag);
    } else if (!wantTag && v.tag) {
      dropSprite(v.tag);
      v.tag = null;
    }
    // balão "!" de quem precisa de você
    if (a.status === 'waiting' && !v.bubble) {
      v.bubble = label('!', 0.9, { bg: '#ffd66e', fg: '#13173a' });
      agentsLayer.add(v.bubble);
    } else if (a.status !== 'waiting' && v.bubble) {
      dropSprite(v.bubble);
      v.bubble = null;
    }
  }

  function dropSprite(s: THREE.Sprite): void {
    agentsLayer.remove(s);
    s.material.dispose();
  }

  function updateSummary(snap: OfficeSnapshot): void {
    const visibleAgents = snap.agents.filter((a) => visible(a));
    summary = [
      ...floors.map((f, i) => {
        const ids = new Set(f.rooms.map((r) => r.id));
        const here = visibleAgents.filter((a) => ids.has(a.roomId));
        return { id: f.id, name: f.name, color: f.color, agents: here.length, waiting: here.filter((a) => a.status === 'waiting').length, level: i + 1 };
      }),
    ];
    for (const cb of floorsCbs) cb(summary);
  }

  // ------------------------------------------------------------------ câmera

  function flyTo(pos: THREE.Vector3, target: THREE.Vector3, instant = false): void {
    if (instant) {
      camera.position.copy(pos);
      controls.target.copy(target);
      fly = null;
      controls.update();
      return;
    }
    fly = { t: 0, fromPos: camera.position.clone(), toPos: pos, fromTarget: controls.target.clone(), toTarget: target };
  }

  /** Distância para uma área de w x h caber na parte livre da tela. */
  function fit(w: number, h: number): number {
    const i = o.insets();
    const W = o.canvas.clientWidth || window.innerWidth;
    const H = o.canvas.clientHeight || window.innerHeight;
    const freeW = Math.max(0.3, (W - i.left - i.right) / W);
    const freeH = Math.max(0.3, (H - i.top - i.bottom) / H);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max(h / 2 / (tan * freeH), w / 2 / (tan * camera.aspect * freeW));
  }

  function overview(instant = false): void {
    if (insideId) {
      // de cima, como o escritório 2D, com inclinação para ver os rostos
      const up = THREE.MathUtils.degToRad(50);
      const dist = fit(width + 4, (depth + 4) * Math.sin(up) + 3) + (depth / 2) * Math.cos(up);
      flyTo(new THREE.Vector3(0, Math.sin(up) * dist, Math.cos(up) * dist), new THREE.Vector3(0, 0, 0), instant);
      return;
    }
    const mid = height * 0.5 + 0.5;
    const dist = fit(width + 9, height + 8) + depth / 2;
    const dir = new THREE.Vector3(0.36, 0.24, 1).normalize();
    flyTo(new THREE.Vector3(0, mid, 0).addScaledVector(dir, dist), new THREE.Vector3(0, mid, 0), instant);
  }

  function applySelection(focus: boolean): void {
    const v = selection?.type === 'agent' ? views.get(selection.id) : undefined;
    ring.visible = !!v;
    if (v && focus) {
      const p = v.target;
      flyTo(insideId ? new THREE.Vector3(p.x + 2, p.y + 11, p.z + 12) : new THREE.Vector3(p.x + 4, p.y + 4.2, p.z + 13), new THREE.Vector3(p.x, p.y + 1, p.z));
    }
    if (selection?.type === 'room' && focus) {
      const r = rooms.get(selection.id);
      if (r) flyTo(insideId ? new THREE.Vector3(r.cx, 17, r.cz + 15) : new THREE.Vector3(r.cx + 2, r.level * FLOOR_H + 5, r.cz + 12), new THREE.Vector3(r.cx, r.level * FLOOR_H + 1, r.cz));
    }
  }

  // ------------------------------------------------------------------ clique

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  function pickAt(ev: PointerEvent): string | null {
    const r = o.canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(agentsLayer.children, true);
    for (const h of hits) {
      const id = h.object.userData.agentId as string | undefined;
      if (id) return id;
    }
    return null;
  }
  /** Andar (empresa) embaixo do cursor, no prédio todo. Usa o raio da última chamada de pickAt. */
  const bounds = new THREE.Box3();
  const at = new THREE.Vector3();
  function floorAt(): string | null {
    if (insideId) return null;
    let best: string | null = null;
    let near = Infinity;
    floors.forEach((f, i) => {
      const y = (i + 1) * FLOOR_H;
      bounds.min.set(-width / 2, y - BAND, -depth / 2);
      bounds.max.set(width / 2, y + FLOOR_H - BAND, depth / 2 + 0.3);
      if (!ray.ray.intersectBox(bounds, at)) return;
      const d = at.distanceTo(camera.position);
      if (d < near) {
        near = d;
        best = f.id;
      }
    });
    return best;
  }
  function enter(id: string | null): void {
    if (id === insideId) {
      overview();
      return;
    }
    insideId = id;
    const snap = o.store.snapshot;
    if (snap && running) sync(snap);
  }
  /** Seleção de alguém de outra empresa: entra na empresa dele. */
  function follow(sel: Selection): void {
    if (!sel || !insideId) return;
    const roomId = sel.type === 'room' ? sel.id : o.store.snapshot?.agents.find((a) => a.id === sel.id)?.roomId;
    const f = floors.find((x) => x.rooms.some((r) => r.id === roomId));
    if (f) insideId = f.id;
  }
  o.canvas.addEventListener('pointerdown', (ev) => {
    down = { x: ev.clientX, y: ev.clientY };
    fly = null;
  });
  o.canvas.addEventListener('pointerup', (ev) => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) return;
    down = null;
    const id = pickAt(ev);
    if (id) {
      o.onPick({ type: 'agent', id });
      return;
    }
    const f = floorAt();
    if (f) enter(f);
  });
  let hoverAt = 0;
  o.canvas.addEventListener('pointermove', (ev) => {
    if (ev.buttons || performance.now() - hoverAt < 60) return;
    hoverAt = performance.now();
    o.canvas.style.cursor = pickAt(ev) || floorAt() ? 'pointer' : 'grab';
  });

  // ------------------------------------------------------------------ laço

  let viewKey = '';
  function resize(): void {
    const w = o.canvas.clientWidth || window.innerWidth;
    const h = o.canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    viewKey = '';
    applyInsets();
  }

  /** Centraliza o prédio na parte livre da tela (sem a barra do topo, o painel lateral e o feed). */
  function applyInsets(): void {
    const w = o.canvas.clientWidth || window.innerWidth;
    const h = o.canvas.clientHeight || window.innerHeight;
    const i = o.insets();
    const dx = Math.round((i.left - i.right) / 2);
    const dy = Math.round((i.top - i.bottom) / 2);
    const key = `${w}x${h}:${dx}:${dy}`;
    if (key === viewKey) return;
    viewKey = key;
    if (dx || dy) camera.setViewOffset(w, h, -dx, -dy, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => running && resize());

  function frame(): void {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt * 1.6);
      const e = 1 - (1 - fly.t) ** 3;
      camera.position.lerpVectors(fly.fromPos, fly.toPos, e);
      controls.target.lerpVectors(fly.fromTarget, fly.toTarget, e);
      if (fly.t >= 1) fly = null;
    }
    applyInsets();
    controls.update();
    for (const v of views.values()) {
      const root = v.person.root;
      root.position.lerp(v.target, Math.min(1, dt * 4));
      v.person.update(dt);
      const top = root.position.y + 2.1 * root.scale.y;
      // de longe, as etiquetas crescem para continuar legíveis
      const k = THREE.MathUtils.clamp(camera.position.distanceTo(root.position) / 34, 0.8, 1.15);
      for (const s of [v.tag, v.bubble]) {
        if (!s) continue;
        const base = (s.userData.base ??= s.scale.clone()) as THREE.Vector3;
        s.scale.set(base.x * k, base.y * k, 1);
      }
      if (v.tag) v.tag.position.set(root.position.x, top + 0.25 * k, root.position.z);
      if (v.bubble) v.bubble.position.set(root.position.x, top + (v.tag ? 0.8 : 0.35) * k + Math.sin(t * 5) * 0.08, root.position.z);
    }
    const sel = selection?.type === 'agent' ? views.get(selection.id) : undefined;
    if (sel) {
      ring.position.set(sel.person.root.position.x, sel.target.y + 0.08, sel.person.root.position.z);
      ring.rotation.z = t;
    }
    sky.update(t);
    renderer.render(scene, camera);
  }

  // dados
  o.store.on('snapshot', (snap) => {
    if (running) sync(snap);
  });
  onCompaniesChange(() => {
    layoutKey = '';
    const snap = o.store.snapshot;
    if (snap) sync(snap);
  });

  return {
    show() {
      if (running) return;
      running = true;
      o.canvas.hidden = false;
      resize();
      const snap = o.store.snapshot;
      if (snap) sync(snap);
      last = performance.now();
      frame();
    },
    hide() {
      running = false;
      cancelAnimationFrame(raf);
      o.canvas.hidden = true;
    },
    setSelection(sel, focus) {
      selection = sel;
      if (focus) follow(sel);
      const snap = o.store.snapshot;
      if (snap && running) sync(snap);
      applySelection(!!focus);
    },
    enter,
    inside: () => insideId,
    overview: () => overview(),
    zoomBy(f) {
      const dir = camera.position.clone().sub(controls.target);
      const len = THREE.MathUtils.clamp(dir.length() / f, controls.minDistance, controls.maxDistance);
      flyTo(controls.target.clone().add(dir.setLength(len)), controls.target.clone());
    },
    floors: () => summary,
    onFloors(cb) {
      floorsCbs.push(cb);
    },
  };
}

// ------------------------------------------------------------------ cenário

/** A nuvem em que o prédio fica (como na logo): cubos brancos fofinhos, base azulada e um rostinho na frente. */
function makeCloud(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const step = 1.5;
  const rx = w / 2 + 8;
  const rz = d / 2 + 8;
  const top: THREE.Matrix4[] = [];
  const low: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const quant = (v: number) => Math.round(v / 0.75) * 0.75;
  // bolhas da borda: a nuvem sobe um pouco em volta do prédio
  const bump = (x: number, z: number) => 0.9 * (Math.sin(x * 0.45 + 1) * Math.cos(z * 0.38) + 1);
  const front = new Map<number, number>();
  for (let x = -rx; x <= rx; x += step) {
    for (let z = -rz; z <= rz; z += step) {
      const r = Math.pow(Math.abs(x / rx), 2.6) + Math.pow(Math.abs(z / rz), 2.6);
      if (r > 1) continue;
      const inside = Math.abs(x) < w / 2 + 0.5 && Math.abs(z) < d / 2 + 0.5;
      const edge = 1 - r;
      const h = inside || z > d / 2 ? 0 : quant(Math.min(1.5, edge * 4) * 0.5 * bump(x, z));
      const thick = quant(1.5 + 5 * Math.sqrt(edge) + 0.8 * Math.sin(x * 0.7) * Math.cos(z * 0.6));
      const midY = -thick * 0.5;
      top.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (h + midY) / 2 - 0.01, z), q, new THREE.Vector3(step, h - midY, step)));
      low.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (midY - thick) / 2, z), q, new THREE.Vector3(step, thick - Math.abs(midY), step)));
      if (thick > 3) front.set(Math.round(x), Math.max(front.get(Math.round(x)) ?? -Infinity, z));
    }
  }
  const make = (list: THREE.Matrix4[], color: string) => {
    const m = new THREE.InstancedMesh(geo(1, 1, 1), mat(color, { emissive: color, emissiveIntensity: 0.05 }), list.length);
    list.forEach((mx, i) => m.setMatrixAt(i, mx));
    m.receiveShadow = true;
    g.add(m);
  };
  make(top, '#e6effc');
  make(low, '#b3cdf5');
  // rosto da nuvem, na frente
  const zAt = (x: number) => {
    let best = rz - 3;
    for (const [k, v] of front) if (Math.abs(k - x) <= 1) best = Math.max(best, v);
    return best + step / 2 + 0.05;
  };
  const eye = mat('#13173a');
  for (const sx of [-2.2, 2.2]) g.add(box(0.55, 1, 0.2, sx, -1.9, zAt(sx), eye, { shadow: false }));
  g.add(box(1.4, 0.35, 0.2, 0, -2.5, zAt(0), eye, { shadow: false }));
  for (const sx of [-3.7, 3.7]) g.add(box(1, 0.4, 0.2, sx, -2.35, zAt(sx), mat('#f6a3c4'), { shadow: false }));
  return g;
}

/** Térreo: balcão da recepção, elevador, sofás, plantas e a placa do Nuvilandia. */
function furnishLobby(g: THREE.Group, w: number, d: number): void {
  const back = -d / 2 + 0.3;
  const sign = plate('Nuvilandia', 1.1, 9, { bg: '#13173a', fg: '#ffffff', accent: '#7fd4ff' });
  sign.position.set(0, 2.25, back + 0.1);
  g.add(sign);
  g.add(box(5, 1.15, 1.1, 0, 0, back + 2.4, mat('#7fd4ff')));
  g.add(box(5.3, 0.16, 1.4, 0, 1.12, back + 2.4, mat('#ffffff')));
  g.add(box(4.4, 0.2, 0.06, 0, 0.5, back + 2.98, mat('#ffffff'), { shadow: false }));
  g.add(box(4.5, 0.06, d - 3.8, 0, 0.04, 1.4, mat('#f28fb8'), { shadow: false }));
  // elevador
  const ex = w / 2 - 3;
  g.add(box(2.6, 3, 0.2, ex, 0, back + 0.1, mat('#3a4a78')));
  for (const sx of [-0.55, 0.55]) g.add(box(1, 2.5, 0.12, ex + sx, 0.1, back + 0.22, mat('#cdd6ea')));
  g.add(box(0.5, 0.2, 0.08, ex, 2.72, back + 0.24, mat('#8fe3a8', { emissive: '#3fd07a', emissiveIntensity: 0.8 }), { shadow: false }));
  for (const x of [-w / 2 + 3, -w / 2 + 6]) makeWindow(g, x, 1.4, back - 0.02);
  for (const [x, c] of [[-w / 2 + 4.4, '#b79cff'], [w / 2 - 4.6, '#6ee0d4']] as const) {
    g.add(box(3.6, 0.55, 1.4, x, 0.1, 0.6, mat(c)));
    g.add(box(3.6, 0.95, 0.4, x, 0.4, 0, mat(c)));
    for (const sx of [-1.75, 1.75]) g.add(box(0.4, 0.75, 1.4, x + sx, 0.1, 0.6, mat(shade(c, -0.12))));
    g.add(box(0.6, 0.5, 0.25, x - 0.9, 0.62, 0.4, mat('#ffd66e')));
  }
  makePlant(g, -w / 2 + 1.3, 0, back + 1, 1.2);
  makePlant(g, w / 2 - 1.2, 0, d / 2 - 1.2, 1.1);
}

/** Telhado: laje, mureta, a placa do Nuvilandia e a antena com a bandeirinha rosa da logo. */
function makeRoof(w: number, d: number, y: number): THREE.Group {
  const g = new THREE.Group();
  g.add(box(w + 0.6, SLAB, d + 0.6, 0, y - SLAB, 0, mat('#2b3f78'), { shadow: false }));
  const parapet = mat('#3a5bb0');
  g.add(box(w + 0.6, 0.6, 0.3, 0, y, d / 2 + 0.15, parapet));
  g.add(box(w + 0.6, 0.6, 0.3, 0, y, -d / 2 - 0.15, parapet));
  for (const sx of [-1, 1]) g.add(box(0.3, 0.6, d + 0.6, sx * (w / 2 + 0.15), y, 0, parapet));
  g.add(box(0.25, 4.5, 0.25, -w / 2 + 3, y, -d / 2 + 2, mat('#2b3f78')));
  g.add(box(1.6, 1, 0.12, -w / 2 + 3.9, y + 3.4, -d / 2 + 2, mat('#f28fb8')));
  g.add(box(2.4, 1.2, 2.4, w / 2 - 3, y, -d / 2 + 2.5, mat('#cfd8ea')));
  const sign = plate('Nuvilandia', 1.6, Math.min(w * 0.7, 16), { bg: '#13173a', fg: '#ffffff', accent: '#7fd4ff' });
  sign.position.set(0, y + 1.7, d / 2 - 0.6);
  g.add(sign);
  g.add(box(0.2, 1, 0.2, -3, y, d / 2 - 0.7, mat('#3a4a78')));
  g.add(box(0.2, 1, 0.2, 3, y, d / 2 - 0.7, mat('#3a4a78')));
  return g;
}

/** Nuvens soltas passando ao redor. */
function makeSky(): { group: THREE.Group; update(t: number): void } {
  const group = new THREE.Group();
  const puffs: { m: THREE.Group; speed: number; base: number }[] = [];
  const rnd = mulberry(42);
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Group();
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) m.add(box(3 + rnd() * 3, 1.5 + rnd(), 2.5 + rnd() * 2, k * 2.2, rnd() * 0.8, rnd(), mat('#ffffff'), { shadow: false }));
    const a = rnd() * Math.PI * 2;
    const r = 45 + rnd() * 50;
    m.position.set(Math.cos(a) * r, 5 + rnd() * 40, Math.sin(a) * r - 20);
    group.add(m);
    puffs.push({ m, speed: 0.6 + rnd() * 0.8, base: m.position.x });
  }
  return {
    group,
    update(t) {
      for (const p of puffs) p.m.position.x = ((p.base + t * p.speed + 120) % 240) - 120;
    },
  };
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
