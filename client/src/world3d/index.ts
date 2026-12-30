// O Nuvilandia em 3D (botão 3D na barra): o mesmo escritório do 2D, em volume (office.ts), de noite e em neon, visto
// por uma câmera que gira. Duas vistas: uma empresa por dentro, e o prédio todo, com um andar por empresa. Carregado só
// na primeira vez que a vista abre (quem não usa não baixa o three.js).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tr } from '../../../shared/i18n';
import type { AccountInfo, OfficeSnapshot } from '../../../shared/types';
import { floorsFor, loadCompanies, onCompaniesChange, type Floor } from '../companies';
import type { OfficeStore } from '../net/store';
import type { Selection, WorldOptions } from '../world/api';
import { waitBubbleText } from '../world/render/overlay';
import { Labels } from './labels';
import { City, NIGHT } from './city';
import { projectColor } from './noir';
import { LEDGE, Office3D, type PersonView } from './office';

/** Distância entre um andar e o de cima (px): o bastante para ver o escritório inteiro de cada um. */
const GAP = 380;
const RECENT_MS = 6_000;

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
  options(): WorldOptions;
  hidden(id: string): boolean;
  /** Quanto da tela a interface cobre de cada lado (px). */
  insets(): { left: number; top: number; right: number; bottom: number };
}

export function createBuilding3D(o: Building3DOptions): Building3D {
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(NIGHT, 1);
  const labels = new Labels(o.canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 20, 12_000);
  const controls = new OrbitControls(camera, o.canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.42;
  // as costas das paredes não têm o que mostrar: gira para os lados, mas não dá a volta
  controls.minAzimuthAngle = -1.1;
  controls.maxAzimuthAngle = 1.1;
  controls.minDistance = 160;
  controls.maxDistance = 7000;
  controls.screenSpacePanning = false;
  // arrastar move, como no 2D; botão direito (ou dois dedos) gira
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  o.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // piso iluminado = cor exata do pixel; as frentes ficam um pouco mais escuras e dão o volume
  scene.add(new THREE.AmbientLight('#ffffff', Math.PI * 0.66));
  const sun = new THREE.DirectionalLight('#ffffff', Math.PI * 0.42);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const offices = new Map<string, Office3D>();
  const frameGroup = new THREE.Group();
  scene.add(frameGroup);
  let floors: Floor[] = [];
  let summary: FloorSummary[] = [];
  let accounts = new Map<string, AccountInfo>();
  let selection: Selection = null;
  let hover: string | null = null;
  const floorsCbs: ((f: FloorSummary[]) => void)[] = [];
  const ring = new THREE.Mesh(new THREE.RingGeometry(9, 12, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7fe3ff', transparent: true, opacity: 0.9 }));
  ring.visible = false;
  scene.add(ring);

  let running = false;
  let raf = 0;
  let last = 0;
  let fly: { t: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null = null;
  /** O que a câmera já enquadrou: vista e tamanho. */
  let framed = '';
  /** Câmera acompanhando o agente selecionado (até o usuário mexer nela). */
  let track: { id: string; at: THREE.Vector3 } | null = null;
  let stackKey = '';
  let city: City | null = null;
  let cityWidth = 0;
  /** Empresa aberta (vista por dentro); null = prédio todo. */
  let insideId: string | null = null;

  // ------------------------------------------------------------------ andares

  function sync(snap: OfficeSnapshot): void {
    accounts = new Map(snap.accounts.map((a) => [a.id, a]));
    floors = floorsFor(snap.rooms, loadCompanies(), tr('Outros'));
    if (insideId && !floors.some((f) => f.id === insideId)) insideId = null;
    const now = Date.now();
    const dismissed = snap.agents.filter((a) => o.hidden(a.id)).map((a) => a.id);
    for (const [id, off] of offices) {
      if (floors.some((f) => f.id === id)) continue;
      off.dispose();
      offices.delete(id);
    }
    for (const f of floors) {
      let off = offices.get(f.id);
      // por dentro de uma empresa, as outras esperam: só são montadas quando o prédio aparecer
      if (!off && insideId && f.id !== insideId) continue;
      if (!off) {
        off = new Office3D(o.options);
        offices.set(f.id, off);
        scene.add(off.group);
      }
      const ids = new Set(f.rooms.map((r) => r.id));
      off.sync({ ...snap, rooms: f.rooms, agents: snap.agents.filter((a) => ids.has(a.roomId)) }, dismissed, now);
    }
    const seen = snap.agents.filter((a) => a.status !== 'offline' && a.status !== 'done' && !o.hidden(a.id));
    summary = floors.map((f, i) => {
      const ids = new Set(f.rooms.map((r) => r.id));
      const here = seen.filter((a) => ids.has(a.roomId));
      return { id: f.id, name: f.name, color: f.color, agents: here.length, waiting: here.filter((a) => a.status === 'waiting').length, level: i + 1 };
    });
    for (const cb of floorsCbs) cb(summary);
  }

  const shown = (): Floor[] => (insideId ? floors.filter((f) => f.id === insideId) : floors);

  /** Põe cada andar no lugar e refaz a estrutura do prédio (vigas e faixas na cor de cada empresa) se algo mudou. */
  function arrange(): void {
    const list = shown();
    for (const [id, off] of offices) off.group.visible = list.some((f) => f.id === id);
    const W = maxWidth();
    list.forEach((f, i) => {
      const off = offices.get(f.id);
      if (!off) return;
      off.group.position.set(-off.width / 2, i * GAP, -off.depth / 2);
    });
    const key = `${insideId ?? ''}|${W}|${list.map((f) => `${f.id}${f.color}${offices.get(f.id)?.width}`).join()}`;
    if (key !== stackKey) {
      stackKey = key;
      for (const m of [...frameGroup.children] as THREE.Mesh[]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      frameGroup.clear();
      if (!insideId) {
        const D = 29 * 16;
        list.forEach((f, i) => {
          const w = offices.get(f.id)?.width ?? W;
          if (!i) return;
          const below = Math.min(w, offices.get(list[i - 1].id)?.width ?? w);
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
              const col = new THREE.Mesh(new THREE.BoxGeometry(7, GAP - 16, 7), new THREE.MeshLambertMaterial({ color: '#24232b' }));
              col.position.set(sx * (below / 2 + LEDGE - 8), i * GAP - 16 - (GAP - 16) / 2, sz > 0 ? D / 2 + LEDGE - 8 : -D / 2 - 4);
              frameGroup.add(col);
            }
        });
      }
      // a cidade em volta, do tamanho do prédio
      if (W && W !== cityWidth) {
        cityWidth = W;
        city?.dispose();
        city = new City(W + LEDGE * 2, 29 * 16 + LEDGE * 2);
        city.group.position.y = -26;
        scene.add(city.group);
      }
      // sombras só por dentro: no prédio, um andar escureceria o outro
      sun.castShadow = !!insideId || list.length < 2;
      const span = Math.max(W, 29 * 16) * 0.72;
      sun.position.set(span * 0.42, span * 1.5, span * 0.72);
      const sc = sun.shadow.camera;
      sc.left = sc.bottom = -span;
      sc.right = sc.top = span;
      sc.near = 1;
      sc.far = span * 4;
      sc.updateProjectionMatrix();
    }
    const view = `${insideId ?? ''}|${W}|${list.length}`;
    if (W && view !== framed) {
      overview(!framed);
      framed = view;
    }
  }

  function maxWidth(): number {
    let w = 0;
    for (const f of shown()) w = Math.max(w, offices.get(f.id)?.width ?? 0);
    return w;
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
    track = null;
    const W = maxWidth() || 1000;
    const D = 29 * 16;
    // por dentro, de cima como o 2D; o prédio todo, mais de lado
    const up = THREE.MathUtils.degToRad(insideId ? 46 : 30);
    const side = insideId ? 0.2 : 0.5;
    const n = insideId ? 1 : Math.max(1, floors.length);
    const H = (n - 1) * GAP;
    const dist = (insideId ? 1 : 1.06) * fit(insideId ? W + 60 : W * Math.cos(side) + D * Math.sin(side) + 440, (insideId ? D : W * Math.sin(side) + D * Math.cos(side)) * Math.sin(up) + H * Math.cos(up) + 60) + (insideId ? 0.3 : 0.5) * D * Math.cos(up);
    const target = new THREE.Vector3(0, H / 2, 0);
    flyTo(new THREE.Vector3(Math.sin(side) * Math.cos(up), Math.sin(up), Math.cos(side) * Math.cos(up)).multiplyScalar(dist).add(target), target, instant);
  }

  function find(id: string): { v: PersonView; off: Office3D } | null {
    for (const f of shown()) {
      const off = offices.get(f.id);
      const v = off?.people.get(id);
      if (off && v) return { v, off };
    }
    return null;
  }

  function focusSelection(): void {
    const near = new THREE.Vector3(0, 0.78, 0.62).normalize();
    let at: THREE.Vector3 | null = null;
    let dist = 620;
    track = null;
    if (selection?.type === 'agent') {
      const hit = find(selection.id);
      if (hit) {
        at = hit.v.mesh.position.clone().add(hit.off.group.position);
        track = { id: selection.id, at: at.clone() };
      }
    } else if (selection?.type === 'room') {
      dist = 900;
      for (const f of shown()) {
        const off = offices.get(f.id);
        const r = off?.sim.rooms.get(selection.id)?.layout.rect;
        if (off && r) at = new THREE.Vector3((r.x + r.w / 2) * 16, 0, (r.y + r.h / 2) * 16).add(off.group.position);
      }
    }
    if (at) flyTo(at.clone().addScaledVector(near, dist), at);
  }

  // ------------------------------------------------------------------ clique

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  function pickAt(ev: PointerEvent): string | null {
    const r = o.canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list: THREE.Object3D[] = [];
    for (const f of shown()) for (const v of offices.get(f.id)?.people.values() ?? []) if (v.shown) list.push(v.mesh);
    return (ray.intersectObjects(list, false)[0]?.object.userData.agentId as string | undefined) ?? null;
  }
  /** Andar (empresa) embaixo do cursor, no prédio todo. Usa o raio da última chamada de pickAt. */
  const bounds = new THREE.Box3();
  const at = new THREE.Vector3();
  function floorAt(): string | null {
    if (insideId) return null;
    let best: string | null = null;
    let near = Infinity;
    floors.forEach((f, i) => {
      const off = offices.get(f.id);
      if (!off) return;
      bounds.min.set(-off.width / 2, i * GAP - 16, -off.depth / 2);
      bounds.max.set(off.width / 2, i * GAP + 30, off.depth / 2 + 12);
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
    if (!sel) return;
    const roomId = sel.type === 'room' ? sel.id : o.store.snapshot?.agents.find((a) => a.id === sel.id)?.roomId;
    const f = floors.find((x) => x.rooms.some((r) => r.id === roomId));
    if (f && insideId) insideId = f.id;
  }
  o.canvas.addEventListener('pointerdown', (ev) => {
    down = { x: ev.clientX, y: ev.clientY };
    fly = null;
    track = null;
  });
  o.canvas.addEventListener('wheel', () => (fly = null), { passive: true });
  o.canvas.addEventListener('pointerup', (ev) => {
    if (!down || ev.button !== 0 || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) return;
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
    hover = pickAt(ev);
    o.canvas.style.cursor = hover || floorAt() ? 'pointer' : 'grab';
  });

  // ------------------------------------------------------------------ etiquetas

  const p3 = new THREE.Vector3();
  let vw = 0;
  let vh = 0;
  /** Ponto do mundo → tela (px CSS). */
  function project(x: number, y: number, z: number): { x: number; y: number } | null {
    p3.set(x, y, z).project(camera);
    if (p3.z > 1) return null;
    return { x: ((p3.x + 1) / 2) * vw, y: ((1 - p3.y) / 2) * vh };
  }

  const waitingIn = (off: Office3D, room: string): number => {
    let n = 0;
    for (const v of off.people.values()) if (v.ch.roomId === room && v.ch.info.status === 'waiting') n++;
    return n;
  };

  function drawLabels(now: number): void {
    labels.begin(vw, vh);
    const opts = o.options();
    const list = shown();
    list.forEach((f, i) => {
      const off = offices.get(f.id);
      if (!off) return;
      const g = off.group.position;
      if (!insideId) {
        const s = project(g.x + off.width + LEDGE, g.y - 4, g.z + off.depth * 0.5);
        const sum = summary[i];
        if (s) labels.callout(f.name, f.color, sum?.agents ?? 0, sum?.waiting ?? 0, s.x, s.y);
      }
      for (const r of off.sim.rooms.values()) {
        if (!r.present || r.ghost) continue;
        const q = r.layout.rect;
        const z = g.z + (q.y + 2) * 16;
        const a = project(g.x + q.x * 16, g.y + 30, z);
        const b = project(g.x + (q.x + q.w) * 16, g.y + 30, z);
        // no prédio de longe, o nome da empresa já basta
        if (!a || !b || (!insideId && b.x - a.x < 90)) continue;
        let n = 0;
        for (const v of off.people.values()) if (v.shown && v.ch.roomId === r.id) n++;
        if (n) labels.neon(r.info.name, projectColor(r.slot), n, r.activity === 'waiting' ? waitingIn(off, r.id) : 0, (a.x + b.x) / 2, (a.y + b.y) / 2 - 4);
      }
      const people = [...off.people.values()].filter((v) => v.shown);
      const prio = (v: PersonView) => (selection?.type === 'agent' && selection.id === v.ch.id ? 3 : v.ch.mode === 'wait' ? 2 : v.ch.info.kind === 'main' ? 1 : 0);
      people.sort((x, y) => prio(y) - prio(x));
      for (const v of people) {
        const { ch } = v;
        const p = prio(v);
        const feet = project(g.x + v.head.x, g.y, g.z + v.head.z + 3);
        const head = project(g.x + v.head.x, v.head.y, g.z + v.head.z);
        if (!feet || !head) continue;
        const act = ch.info.activity;
        const chosen = p === 3 || hover === ch.id;
        if (ch.mode === 'wait') labels.bubble('✋', insideId ? waitBubbleText(ch.info.waitingFor) : '', true, head.x, head.y);
        else if (chosen && act) labels.bubble(act.icon, act.text, false, head.x, head.y);
        else if (insideId && opts.bubbles !== 'none' && act && !ch.leaving && ch.mode === 'work' && (opts.bubbles === 'all' || (ch.activityChangedAt > 0 && now - ch.activityChangedAt < RECENT_MS))) labels.bubble(act.icon, act.text, false, head.x, head.y);
        if (chosen || (insideId && (opts.showNames || p === 2))) labels.name(ch.info.name, accounts.get(ch.info.account), feet.x, feet.y + 2, p === 3 ? 'selected' : p === 2 ? 'wait' : 'normal', p >= 2);
      }
    });
  }

  // ------------------------------------------------------------------ laço

  let viewKey = '';
  function resize(): void {
    vw = o.canvas.clientWidth || window.innerWidth;
    vh = o.canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(o.options().powerSave ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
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

  function frame(ts: number): void {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    // economia de energia: 30 quadros por segundo
    if (o.options().powerSave && ts - last < 31) return;
    const dt = Math.min((ts - last) / 1000, 0.25);
    last = ts;
    const now = Date.now();
    for (const f of shown()) offices.get(f.id)?.update(dt, now);
    arrange();
    if (fly) {
      fly.t = Math.min(1, fly.t + dt * 1.6);
      const e = 1 - (1 - fly.t) ** 3;
      camera.position.lerpVectors(fly.fromPos, fly.toPos, e);
      controls.target.lerpVectors(fly.fromTarget, fly.toTarget, e);
      if (fly.t >= 1) fly = null;
    }
    if (track) {
      const hit = find(track.id);
      if (!hit) track = null;
      else if (hit.v.shown) {
        p3.copy(hit.v.mesh.position).add(hit.off.group.position).setY(track.at.y);
        const move = p3.clone().sub(track.at);
        track.at.copy(p3);
        for (const v of [camera.position, controls.target]) v.add(move);
        if (fly) for (const v of [fly.fromPos, fly.toPos, fly.fromTarget, fly.toTarget]) v.add(move);
      }
    }
    applyInsets();
    controls.update();
    city?.update(dt, ts / 1000);
    const sel = selection?.type === 'agent' ? find(selection.id) : null;
    ring.visible = !!sel?.v.shown;
    if (sel) ring.position.copy(sel.v.mesh.position).setY(0.6).add(sel.off.group.position);
    renderer.render(scene, camera);
    drawLabels(now);
  }

  // dados
  o.store.on('snapshot', (snap) => {
    if (running) sync(snap);
  });
  let assigned = JSON.stringify(loadCompanies().assign);
  onCompaniesChange((state) => {
    // projeto que mudou de empresa: os andares recomeçam, sem a sala antiga se despedindo no andar de onde saiu
    const next = JSON.stringify(state.assign);
    if (next !== assigned) {
      assigned = next;
      for (const off of offices.values()) off.dispose();
      offices.clear();
    }
    const snap = o.store.snapshot;
    if (snap && running) sync(snap);
  });

  return {
    show() {
      if (running) return;
      running = true;
      o.canvas.hidden = false;
      labels.canvas.hidden = false;
      resize();
      const snap = o.store.snapshot;
      if (snap) sync(snap);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    hide() {
      running = false;
      cancelAnimationFrame(raf);
      o.canvas.hidden = true;
      labels.canvas.hidden = true;
    },
    setSelection(sel, focus) {
      selection = sel;
      if (!focus) return;
      const before = insideId;
      follow(sel);
      const snap = o.store.snapshot;
      if (snap && running && before !== insideId) {
        sync(snap);
        for (const f of shown()) offices.get(f.id)?.update(0, Date.now());
        arrange();
      }
      focusSelection();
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
