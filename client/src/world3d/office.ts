// O escritório de uma empresa em 3D. Quem manda é o MESMO motor do 2D (world/sim): salas, móveis, luzes e os passos de
// cada personagem saem dele; aqui só se dá volume a tudo, com os pixels da própria arte (voxel.ts, furniture.ts).
import * as THREE from 'three';
import type { OfficeSnapshot } from '../../../shared/types';
import * as art from '../art';
import { TILE, type ArtModule, type FurnitureKind, type Rect, type Sprite, type WallStyle } from '../art/api';
import { capColor } from '../art/surfaces/walls';
import type { WorldOptions } from '../world/api';
import { BUILDING_H, COL_W, CORRIDOR_H, CORRIDOR_Y, coreCols, SOUTH_Y } from '../world/constants';
import { ENTRANCE_ROW } from '../world/layout/corridor';
import { layoutExterior, slotShell, type SlotShell } from '../world/layout/exterior';
import { slotAt } from '../world/layout/geometry';
import type { ExteriorProp, WallSegment } from '../world/layout/types';
import { daylightModeOf, effectiveHour, parseHourParam } from '../world/render/daylight';
import { entranceDoorSprite, propSprite } from '../world/render/props';
import { buildAreaVis, furnitureSprites, wallItemOrigin, wallSprites, type AreaVis, type WallVis } from '../world/render/scene';
import { screenModeFor } from '../world/sim/behavior';
import type { Character } from '../world/sim/character';
import { Sim } from '../world/sim/sim';
import { addFurniture, type ScreenSpot } from './furniture';
import { LightMap, type Lamp, type LitArea } from './light';
import { hexOf, pixelsOf, VoxelBuilder } from './voxel';

const A = art as unknown as ArtModule;
const WALL_H = 28;
const WALL_T = 8;
/** Até onde vai o jardim em volta do prédio (px). */
const GARDEN = 9 * TILE;
/** Personagens um pouco mais altos que o sprite: a câmera os vê de cima. */
const TALL = 1.12;
const PROP_DEPTH: Partial<Record<ExteriorProp['kind'], number>> = { tree: 13, pine: 12, bush: 8, flowers: 5, lamp: 4, rock: 6, parasol: 14, bench: 6, hedge: 7, totem: 4 };

/** Uma área desenhada na cena (sala, copa, corredor, jardim de uma vaga). */
interface AreaNode {
  key: string;
  group: THREE.Group;
  vis: AreaVis | null;
  screens: DeskScreen[];
  live: LivePlane[];
  lamps: Lamp[];
}

/** Superfície redesenhada de tempos em tempos (janela, relógio, quadro, tela). */
interface LivePlane {
  every: number;
  next: number;
  draw(now: number): void;
  dispose(): void;
}

interface DeskScreen {
  seat?: string;
  seed: number;
  mode: string;
  next: number;
  plane: Plane;
}

interface Plane {
  mesh: THREE.Mesh;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  w: number;
  h: number;
}

export interface PersonView {
  ch: Character;
  mesh: THREE.Mesh;
  /** Topo da cabeça (mundo). */
  head: THREE.Vector3;
  shown: boolean;
}

function pixelTexture(c: HTMLCanvasElement, mip = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mip;
  t.anisotropy = mip ? 8 : 1;
  return t;
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingEnabled = false;
  return [c, x];
}

/** Quadros de personagem prontos: os mais antigos saem da placa de vídeo (voltam sozinhos se forem usados de novo). */
const people = new Map<HTMLCanvasElement, THREE.BufferGeometry>();
const PEOPLE_MAX = 700;
/** Personagem em volume: o sprite da pose, arredondado, com os pés na origem. */
function personGeometry(s: Sprite): THREE.BufferGeometry {
  let g = people.get(s.canvas);
  if (!g) {
    const p = pixelsOf(s.canvas);
    const rows = Math.min(p.h, s.ay + 1);
    if (people.size >= PEOPLE_MAX) {
      const [old, geo] = people.entries().next().value!;
      geo.dispose();
      people.delete(old);
    }
    people.set(s.canvas, (g = new VoxelBuilder().puff(p, { y0: 0, y1: rows }, -s.ax, 0, 0, 5, TALL).build()));
  }
  return g;
}

export class Office3D {
  readonly group = new THREE.Group();
  readonly sim: Sim;
  readonly people = new Map<string, PersonView>();
  /** Tamanho do prédio (px). */
  width = 0;
  readonly depth = BUILDING_H * TILE;
  night = 0;
  /** Cor do gramado com a luz da hora: vira o fundo da tela. */
  readonly backdrop = new THREE.Color('#8fb573');
  private readonly grass = new THREE.Color('#8fb573');
  private readonly light = new LightMap();
  /** `?hora=22` na URL, como no 2D. */
  private readonly forcedHour = parseHourParam(window.location.search);
  private readonly solid: THREE.MeshLambertMaterial;
  private readonly nodes = new Map<string, AreaNode>();
  private readonly garden = new THREE.Group();
  private readonly slab = new THREE.Group();
  private floorKey = '';
  private floor: THREE.Mesh | null = null;
  private lightAt = 0;
  private streetLamps: Lamp[] = [];
  private elevators: { mesh: THREE.Mesh; state: number; vis: WallVis }[] = [];
  private entrance: { mesh: THREE.Mesh; state: number } | null = null;
  private roomSig = '';

  constructor(private readonly options: () => WorldOptions) {
    this.sim = new Sim(A, options, null, { cars: false });
    this.solid = this.light.apply(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.group.add(this.garden, this.slab);
  }

  sync(snap: OfficeSnapshot, dismissed: readonly string[], now: number): void {
    this.sim.setDismissed(dismissed);
    this.sim.applySnapshot(snap, now);
  }

  /** Jardim em volta (uma empresa só, ou a mais baixa do prédio) ou só a laje. */
  setGarden(on: boolean): void {
    this.garden.visible = on;
    this.slab.visible = !on;
  }

  update(dt: number, now: number): void {
    this.sim.update(dt, now);
    this.sim.effects.length = 0;
    this.sim.social.events.length = 0;
    this.build(now);
    if (now - this.lightAt > 200) {
      this.lightAt = now;
      this.updateLight(now);
    }
    this.updatePeople(now);
    this.updateLive(now);
  }

  // ------------------------------------------------------------------ estrutura

  private build(now: number): void {
    const { sim } = this;
    let sig = `${sim.building.cols}`;
    for (const r of sim.rooms.values()) if (r.present) sig += `|${r.id}:${r.slot}:${r.version}:${r.ghost ? 1 : 0}`;
    if (sig !== this.roomSig) {
      this.roomSig = sig;
      const cols = sim.building.cols;
      this.width = cols * COL_W * TILE;
      const want = new Map<string, () => AreaNode>();
      for (const a of sim.building.core) want.set(`${a.id}`, () => this.areaNode(a.id, buildAreaVis(A, a, undefined, null)));
      want.set(`corredor:${cols}`, () => this.areaNode(`corredor:${cols}`, buildAreaVis(A, sim.building.corridor, undefined, null)));
      const taken = new Set<number>();
      for (const r of sim.rooms.values()) {
        if (!r.present) continue;
        taken.add(r.slot);
        const key = `${r.id}:${r.slot}:${r.version}`;
        want.set(key, () => this.areaNode(key, buildAreaVis(A, r.layout, r, null)));
      }
      const shells: SlotShell[] = [];
      for (let col = coreCols(); col < cols; col++) {
        for (const side of ['north', 'south'] as const) {
          const slot = slotAt(col, side);
          if (taken.has(slot)) continue;
          const sh = slotShell(slot, col === cols - 1);
          shells.push(sh);
          const key = `vaga:${slot}:${cols}`;
          want.set(key, () => this.shellNode(key, sh));
        }
      }
      for (const [key, n] of this.nodes) {
        if (want.has(key)) continue;
        this.dropNode(n);
        this.nodes.delete(key);
      }
      for (const [key, make] of want) {
        if (this.nodes.has(key)) continue;
        const n = make();
        this.nodes.set(key, n);
        this.group.add(n.group);
      }
      this.paintFloor(sig, shells);
      this.buildSurroundings(cols, taken);
      this.lightAt = 0;
    }
    // salas nascendo e sumindo: sobem do chão
    for (const n of this.nodes.values()) {
      const room = n.vis?.room;
      if (room) n.group.scale.y = room.phase === 'ready' ? 1 : Math.max(0.02, room.phase === 'building' ? room.progress(now) : 1 - room.progress(now));
    }
  }

  private mesh(b: VoxelBuilder, cast = true): THREE.Mesh {
    const m = new THREE.Mesh(b.build(), this.solid);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  }

  private areaNode(key: string, vis: AreaVis): AreaNode {
    const node: AreaNode = { key, group: new THREE.Group(), vis, screens: [], live: [], lamps: [] };
    const b = new VoxelBuilder();
    for (const w of vis.layout.walls) this.wall(b, w);
    for (const f of vis.furniture) {
      const s = furnitureSprites(A, f);
      if (!s) continue;
      const spot = addFurniture(b, f.kind, f.variant, s, f.ax, f.ay);
      if (f.kind === 'floor_lamp') node.lamps.push({ x: f.ax, y: f.ay - 6 });
      if (spot) {
        const plane = this.plane(spot, true);
        node.group.add(plane.mesh);
        node.screens.push({ seat: f.seatSpot, seed: f.seed, mode: '', next: 0, plane });
      }
    }
    // itens de parede: os fixos vieram desenhados junto com a parede no 2D; aqui todos viram relevo
    for (const it of vis.layout.wallItems) this.wallItem(b, node, vis, it);
    if (!b.empty) node.group.add(this.mesh(b));
    if (vis.layout.kind === 'corridor') this.addEntrance(node);
    return node;
  }

  private shellNode(key: string, sh: SlotShell): AreaNode {
    const node: AreaNode = { key, group: new THREE.Group(), vis: null, screens: [], live: [], lamps: [] };
    const b = new VoxelBuilder();
    for (const w of sh.walls) this.wall(b, w, 32);
    for (const w of sh.windows) this.wallItem(b, node, null, w);
    for (const p of sh.props) this.prop(b, p);
    node.group.add(this.mesh(b));
    return node;
  }

  /** `foot`: até que linha a parede lateral recua no alto da área (a face fica 2 tiles abaixo do topo da sala). */
  private wall(b: VoxelBuilder, w: WallSegment, foot = 32): void {
    const cap = hexOf(capColor(w.style));
    if (w.kind === 'cap') {
      const face = hexOf(shadeOf(w.style));
      const top = w.y + foot - WALL_T;
      if (w.y + w.h > top) b.box(w.x, w.x + w.w, 0, WALL_H, top, w.y + w.h, face, cap);
      return;
    }
    const h = w.kind === 'face' ? 32 : 16;
    const [c, x] = canvasOf(w.w, h);
    const style: WallStyle = w.style;
    const doors = w.doorways ? { doorways: w.doorways.map((d) => ({ x: d.x - w.x, w: d.w })) } : undefined;
    if (w.kind === 'face') A.drawWallFace(x, 0, 0, w.w, style, doors);
    else A.drawSouthWall(x, 0, 0, w.w, style, doors);
    // o vão da porta fica aberto de verdade
    for (const d of doors?.doorways ?? []) x.clearRect(d.x, 0, d.w, h);
    const p = pixelsOf(c);
    if (w.kind === 'face') b.up(p, { y0: 4, y1: 32 }, w.x, 0, w.y + 32, WALL_T, { top: cap });
    else b.up(p, { y0: 7, y1: 15 }, w.x, 0, w.y + 14, WALL_T, { top: cap });
  }

  private wallItem(b: VoxelBuilder, node: AreaNode, vis: AreaVis | null, it: { id: string; kind: FurnitureKind; variant?: string; cx: number; baseY: number; on: 'face' | 'south' }): void {
    if (it.on === 'south' || it.kind === 'sign') return;
    const v: WallVis = vis?.wallItems.find((w) => w.id === it.id) ?? { ...it, seed: hash(it.id), order: 0, areaId: '' };
    const s = wallSprites(A, it.kind, it.variant === 'wide' ? undefined : it.variant, 0, v.seed)?.base;
    if (!s) return;
    const o = wallItemOrigin(v, s);
    const p = pixelsOf(s.canvas);
    const base = v.baseY - o.y; // linha do sprite que toca o rodapé
    const z = v.baseY + 1.6;
    if (it.kind === 'elevator') {
      const m = this.mesh(this.itemGeometry(s, o.x, v.baseY));
      node.group.add(m);
      this.elevators.push({ mesh: m, state: 0, vis: v });
      return;
    }
    if (it.kind === 'door_frame') {
      b.up(p, { y0: 0, y1: Math.min(p.h, base) }, o.x, 0, z, WALL_T + 3);
      return;
    }
    b.up(p, { y0: 0, y1: p.h }, o.x, base - p.h, z, 1.8);
    const r = s.rects;
    const live = (rect: Rect | undefined, every: number, lit: boolean, draw: (c: CanvasRenderingContext2D, area: Rect, now: number) => void) => {
      if (!rect) return;
      const plane = this.plane({ x: o.x + rect.x, y: base - rect.y, z: z + 0.15, w: rect.w, h: rect.h }, !lit);
      node.group.add(plane.mesh);
      node.live.push({
        every,
        next: 0,
        draw: (now) => {
          plane.ctx.clearRect(0, 0, plane.w, plane.h);
          plane.ctx.drawImage(s.canvas, -rect.x, -rect.y);
          draw(plane.ctx, { x: 0, y: 0, w: plane.w, h: plane.h }, now);
          plane.tex.needsUpdate = true;
        },
        dispose: () => dropPlane(plane),
      });
    };
    if (it.kind === 'window') live(r?.glass, 30_000, true, (c, a, now) => A.drawWindowView(c, a, this.hour(), now, v.seed));
    else if (it.kind === 'clock') live(r?.face, 10_000, true, (c, a) => A.drawClock(c, a, new Date()));
    else if (it.kind === 'whiteboard') live(r?.board, 2_000, true, (c, a, now) => A.drawBoard(c, a, vis?.room?.board ?? [], now));
    else if (it.kind === 'tv') live(r?.tv, 250, false, (c, a, now) => A.drawScreen(c, a, 'show', now, v.seed));
  }

  private itemGeometry(s: Sprite, x: number, baseY: number): VoxelBuilder {
    const p = pixelsOf(s.canvas);
    return new VoxelBuilder().up(p, { y0: 0, y1: Math.min(p.h, s.ay) }, x, 0, baseY + 1.6, 1.8);
  }

  private addEntrance(node: AreaNode): void {
    const m = this.mesh(this.doorGeometry(0));
    node.group.add(m);
    this.entrance = { mesh: m, state: 0 };
  }

  private doorGeometry(state: number): VoxelBuilder {
    const d = entranceDoorSprite(state);
    const p = pixelsOf(d.canvas);
    return new VoxelBuilder().up(p, { y0: 0, y1: Math.min(p.h, d.ay) }, -d.ax, 0, (ENTRANCE_ROW + 1) * TILE - 2, 3);
  }

  private prop(b: VoxelBuilder, p: ExteriorProp): void {
    if (p.kind === 'paving') return;
    const s = propSprite(p);
    const px = pixelsOf(s.canvas);
    const y1 = Math.min(px.h, s.ay);
    const flat = p.kind === 'hedge' || p.kind === 'totem' || p.kind === 'bench';
    if (flat) b.up(px, { y0: 0, y1 }, p.x - s.ax, 0, p.y, PROP_DEPTH[p.kind] ?? 6);
    else b.puff(px, { y0: 0, y1 }, p.x - s.ax, 0, p.y - 4, PROP_DEPTH[p.kind] ?? 8);
  }

  /** Piso do prédio inteiro numa textura só (pisos, tapetes e o jardim das vagas livres). */
  private paintFloor(key: string, shells: readonly SlotShell[]): void {
    if (key === this.floorKey) return;
    this.floorKey = key;
    const [c, x] = canvasOf(this.width, this.depth);
    x.fillStyle = '#d5d9df';
    x.fillRect(0, 0, c.width, c.height);
    for (const n of this.nodes.values()) if (n.vis) x.drawImage(n.vis.floor, n.vis.px.x, n.vis.px.y);
    for (const sh of shells) {
      const r = sh.rect;
      A.drawFloor(x, 'grass', r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE, { seed: 11 });
      for (const f of sh.floors) A.drawFloor(x, f.kind, f.x, f.y, f.w, f.h, { seed: f.seed, tint: f.tint, tint2: f.tint2 });
    }
    // o corredor avança até a parede das salas do sul (que em 3D fica de pé 2 tiles abaixo)
    const empty = new Set(shells.map((s) => s.rect.x + (s.rect.y ? 0.5 : 0)));
    for (let col = 0; col < this.width / (COL_W * TILE); col++) {
      if (empty.has(col * COL_W + 0.5)) continue;
      A.drawFloor(x, 'concrete', col * COL_W * TILE, SOUTH_Y * TILE, COL_W * TILE, 2 * TILE, { seed: 501 });
    }
    if (this.floor) this.dropMesh(this.floor);
    this.floor = this.ground(c, 0, 0, 0.1);
    this.group.add(this.floor);
  }

  private ground(c: HTMLCanvasElement, x: number, z: number, y: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(c.width, c.height).rotateX(-Math.PI / 2).translate(x + c.width / 2, y, z + c.height / 2);
    const m = new THREE.Mesh(g, this.light.apply(new THREE.MeshLambertMaterial({ map: pixelTexture(c, true) })));
    m.receiveShadow = true;
    return m;
  }

  /** Gramado, calçada, rua, árvores e postes; e a laje com a borda, para quando o andar está no meio do prédio. */
  private buildSurroundings(cols: number, taken: ReadonlySet<number>): void {
    for (const g of [this.garden, this.slab]) {
      for (const m of [...g.children]) this.dropMesh(m as THREE.Mesh);
      g.clear();
    }
    const ext = layoutExterior(cols);
    const b0 = ext.bounds;
    const [c, x] = canvasOf(b0.w * TILE, b0.h * TILE);
    x.translate(-b0.x * TILE, -b0.y * TILE);
    for (const f of ext.floors) A.drawFloor(x, f.kind, f.x, f.y, f.w, f.h, { seed: f.seed });
    x.fillStyle = '#e8e4d8';
    for (let i = b0.x * TILE; i < (b0.x + b0.w) * TILE; i += 28) x.fillRect(i, ext.streetY + ext.streetH / 2 - 1, 14, 2);
    // cor média do gramado: o fundo da tela continua o jardim
    const [one, ox] = canvasOf(1, 1);
    ox.imageSmoothingEnabled = true;
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(c, 0, 0, 64, 64, 0, 0, 1, 1);
    this.grass.setHex(Math.max(0, pixelsOf(one).c[0]));
    this.garden.add(this.ground(c, b0.x * TILE, b0.y * TILE, -0.6));
    const b = new VoxelBuilder();
    this.streetLamps = [];
    for (const p of ext.props) {
      if (p.whenRoom !== undefined && !taken.has(p.whenRoom)) continue;
      if (p.x < -GARDEN || p.x > this.width + GARDEN || p.y < -GARDEN * 0.7 || p.y > this.depth + 12 * TILE) continue;
      this.prop(b, p);
      if (p.kind === 'lamp') this.streetLamps.push({ x: p.x, y: p.y, street: true });
    }
    this.garden.add(this.mesh(b));
    const s = new VoxelBuilder().box(-6, this.width + 6, -14, -0.4, -2, this.depth + 6, hexOf('#cfc8bd'), hexOf('#8a8f9c'));
    this.slab.add(this.mesh(s));
  }

  // ------------------------------------------------------------------ luz

  private hour(): number {
    return effectiveHour(daylightModeOf(this.options()), this.forcedHour, new Date());
  }

  private updateLight(now: number): void {
    const areas: LitArea[] = [];
    const lamps: Lamp[] = [...this.streetLamps];
    for (const n of this.nodes.values()) {
      if (!n.vis) continue;
      const p = n.vis.px;
      const { room, layout } = n.vis;
      areas.push({ x: p.x, y: p.y, w: p.w, h: p.h, lit: room ? room.light(now) : layout.kind === 'corridor' || layout.kind === 'reception' ? -1 : 0.75 });
      lamps.push(...n.lamps);
    }
    // o trecho de corredor diante das salas do sul tem a luz do corredor
    areas.push({ x: 0, y: CORRIDOR_Y * TILE, w: this.width, h: (CORRIDOR_H + 1.5) * TILE, lit: -1 });
    const m = 20 * TILE;
    const amb = this.light.update(this.hour(), { x: -m, y: -m, w: this.width + 2 * m, h: this.depth + 2.4 * m }, areas, lamps, this.group.position);
    this.night = amb.night;
    this.backdrop.copy(this.grass).multiply(new THREE.Color(`rgb(${amb.outside.join(',')})`));
  }

  // ------------------------------------------------------------------ personagens

  private updatePeople(now: number): void {
    const seen = new Set<string>();
    for (const ch of this.sim.people()) {
      seen.add(ch.id);
      let v = this.people.get(ch.id);
      if (!v) {
        const mesh = new THREE.Mesh(undefined, this.solid);
        mesh.castShadow = true;
        mesh.userData.agentId = ch.id;
        v = { ch, mesh, head: new THREE.Vector3(), shown: false };
        this.people.set(ch.id, v);
        this.group.add(mesh);
      }
      v.ch = ch;
      v.shown = !(ch.inside || ch.alpha <= 0.4 || now < ch.hiddenUntil || ch.gone);
      v.mesh.visible = v.shown;
      if (!v.shown) continue;
      const n = Math.max(1, A.poseFrameCount(ch.pose) || 1);
      const frame = Math.floor(ch.animT / Math.max(30, A.poseFrameDuration(ch.pose) || 500)) % n;
      const s = A.characterSprite({ appearance: ch.appearance, dir: ch.dir, pose: ch.pose, frame, held: ch.held, seated: ch.seated });
      const geo = personGeometry(s);
      if (v.mesh.geometry !== geo) v.mesh.geometry = geo;
      const lift = ch.seated ? 4 : 0;
      v.mesh.position.set(ch.x + ch.offX, lift, ch.y + ch.offY - (ch.seated ? 5 : 1));
      v.head.set(v.mesh.position.x, this.group.position.y + lift + s.ay * TALL, v.mesh.position.z);
    }
    for (const [id, v] of this.people) {
      if (seen.has(id)) continue;
      this.group.remove(v.mesh);
      this.people.delete(id);
    }
  }

  // ------------------------------------------------------------------ telas, janelas e portas

  private updateLive(now: number): void {
    for (const n of this.nodes.values()) {
      for (const l of n.live) {
        if (now < l.next) continue;
        l.next = now + l.every;
        l.draw(now);
      }
      for (const s of n.screens) {
        const mode = this.screenMode(s, n, now);
        if (mode === s.mode && (now < s.next || mode === 'off')) continue;
        s.mode = mode;
        s.next = now + 180;
        A.drawScreen(s.plane.ctx, { x: 0, y: 0, w: s.plane.w, h: s.plane.h }, mode, now, s.seed);
        s.plane.tex.needsUpdate = true;
      }
    }
    this.elevators.forEach((e, i) => {
      const st = this.sim.elevators[i]?.state ?? 0;
      if (st === e.state) return;
      e.state = st;
      const s = wallSprites(A, 'elevator', undefined, st, e.vis.seed)?.base;
      if (!s) return;
      e.mesh.geometry.dispose();
      e.mesh.geometry = this.itemGeometry(s, wallItemOrigin(e.vis, s).x, e.vis.baseY).build();
    });
    if (this.entrance && this.entrance.state !== this.sim.entrance.state) {
      this.entrance.state = this.sim.entrance.state;
      this.entrance.mesh.geometry.dispose();
      this.entrance.mesh.geometry = this.doorGeometry(this.entrance.state).build();
    }
  }

  /** O mesmo critério do 2D (Renderer.deskScreen): a tela segue a atividade de quem senta ali. */
  private screenMode(s: DeskScreen, n: AreaNode, now: number): Parameters<ArtModule['drawScreen']>[2] {
    const room = n.vis?.room;
    if (room && room.light(now) < 0.3) return 'off';
    const owner = s.seat ? this.sim.spots.ownerOf(s.seat) : undefined;
    const ch = owner ? this.sim.chars.get(owner) : undefined;
    if (!ch || ch.leaving) return 'off';
    if (ch.mode === 'wait') return 'alert';
    if (ch.atSpot !== s.seat) return 'idle';
    if (ch.mode === 'work') return screenModeFor(ch.info.activity?.kind);
    return ch.mode === 'shell' ? 'progress' : 'idle';
  }

  /** `glow`: brilha sozinha (tela ligada), sem a luz da sala. */
  private plane(s: ScreenSpot, glow: boolean): Plane {
    const [c, ctx] = canvasOf(s.w, s.h);
    const tex = pixelTexture(c);
    const mat = glow ? new THREE.MeshBasicMaterial({ map: tex }) : this.light.apply(new THREE.MeshLambertMaterial({ map: tex }));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
    mesh.position.set(s.x + s.w / 2, s.y - s.h / 2, s.z);
    return { mesh, ctx, tex, w: c.width, h: c.height };
  }

  // ------------------------------------------------------------------ limpeza

  private dropMesh(m: THREE.Mesh): void {
    m.removeFromParent();
    m.geometry.dispose();
    const mat = m.material as THREE.MeshLambertMaterial;
    if (mat !== this.solid) {
      mat.map?.dispose();
      mat.dispose();
    }
  }

  private dropNode(n: AreaNode): void {
    for (const l of n.live) l.dispose();
    for (const s of n.screens) dropPlane(s.plane);
    this.elevators = this.elevators.filter((e) => e.mesh.parent !== n.group);
    if (this.entrance?.mesh.parent === n.group) this.entrance = null;
    for (const m of [...n.group.children]) this.dropMesh(m as THREE.Mesh);
    n.group.removeFromParent();
  }

  dispose(): void {
    for (const n of this.nodes.values()) this.dropNode(n);
    for (const g of [this.garden, this.slab]) for (const m of [...g.children]) this.dropMesh(m as THREE.Mesh);
    if (this.floor) this.dropMesh(this.floor);
    this.group.removeFromParent();
    this.solid.dispose();
    this.light.dispose();
  }
}

function dropPlane(p: Plane): void {
  p.mesh.removeFromParent();
  p.mesh.geometry.dispose();
  (p.mesh.material as THREE.Material).dispose();
  p.tex.dispose();
}

const shadeOf = (s: WallStyle): string => s.base;

function hash(s: string): number {
  return art.hash32(s);
}

