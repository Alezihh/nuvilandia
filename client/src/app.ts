// O app do cliente: store (dados) -> mundo (canvas) -> UI (painéis). Carregado por main.ts depois do dicionário do
// idioma ativo, porque vários módulos chamam tr() ao carregar.
import { loadAccess } from './net/access';
import { OfficeStore } from './net/store';
import { createWorld, type Selection, type WorldApi } from './world';
import { createUI } from './ui';
import type { CitySceneHost } from './ui/world/scene-switch';
import type { Building3DHost } from './ui/view3d';
import type { Building3D } from './world3d';
import type { CityScene } from './world/city';
import { loadPrefs, migrateLegacyKeys, safeLocalStorage } from './ui/prefs';
import { setCoreLayout } from './world/constants';
import { getLocale, tr } from '../../shared/i18n';

export function start(): void {
  // Antes de tudo: o mundo (carteiras) e a UI (preferências) leem o localStorage ao serem criados.
  migrateLegacyKeys(safeLocalStorage());
  // O formato do núcleo define a coluna de cada sala: fica fixo até recarregar a página.
  setCoreLayout(loadPrefs(safeLocalStorage()).coreLayout);

  // Idioma escolhido (shared/i18n): leitores de tela e o corretor do navegador seguem o atributo lang.
  document.documentElement.lang = getLocale();
  document.querySelector('meta[name="description"]')?.setAttribute(
    'content',
    tr('Escritório virtual em pixel art que mostra, em tempo real, o que seus agentes do Claude Code estão fazendo.'),
  );

  const params = new URLSearchParams(location.search);
  const store = new OfficeStore({ mock: params.has('mock') });
  const worldCanvas = document.getElementById('world') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui') as HTMLElement;
  const world = createWorld(worldCanvas, store);
  const city = cityHost({ world, worldCanvas, uiRoot, mock: store.mock, params, version: () => store.liveSnapshot?.meta.version ?? '' });
  const building = building3dHost({ world, worldCanvas, store });
  createUI(uiRoot, store, world, city, building);
  // O que esta página pode fazer (porta local ou remota com login) chega antes do primeiro snapshot (ou desiste em
  // poucos segundos e fica a regra de antes).
  if (store.mock) store.connect();
  else {
    void loadAccess().finally(() => store.connect());
    // Reconexão (servidor reiniciado, celular de volta do bloqueio): o acesso pode ter mudado, e o login pode ter
    // vencido (loadAccess leva à tela de entrada).
    let opened = false;
    store.on('connection', (state) => {
      if (state === 'open') {
        if (opened) void loadAccess();
        opened = true;
      } else if (state === 'closed' && opened) void loadAccess();
    });
  }

  // Facilita a depuração pelo console do navegador.
  Object.assign(window, { nuvilandia: { store, world, city, building } });
}

/**
 * A cena da cidade do Nuvilandia World (botão Mundo): um segundo canvas por cima do escritório, carregado só na
 * primeira vez que abre (quem não usa o World não baixa a cidade). Com a cidade na tela, o escritório para de
 * desenhar e o teclado é da cidade; Esc ou o botão Escritório voltam.
 */
function cityHost(o: { world: WorldApi; worldCanvas: HTMLCanvasElement; uiRoot: HTMLElement; mock: boolean; params: URLSearchParams; version: () => string }): CitySceneHost & { scene(): CityScene | null } {
  let scene: CityScene | null = null;
  let loading: Promise<CityScene> | null = null;
  let open = false;
  const canvas = document.createElement('canvas');
  canvas.id = 'city';
  canvas.hidden = true;
  o.worldCanvas.after(canvas);
  const load = (): Promise<CityScene> =>
    (loading ??= Promise.all([import('./world/city'), import('./net/world-stream')]).then(([m, ws]) => {
      // Modo demonstração: a cidade de mentira (`?perf=N` enche N lotes, para medir). Ao vivo: o stream do servidor
      // local (GET /api/world/stream e POST /api/world/cmd).
      const perf = Number(o.params.get('perf'));
      const buildings = o.mock && Number.isFinite(perf) && perf > 0 ? { buildings: perf } : {};
      // a cidade falsa lembra onde eu estava entre um stream e o seguinte desta página (como o servidor, por conta)
      const memory = {};
      scene = m.createCityScene({
        canvas,
        uiRoot: o.uiRoot,
        openStream: () => ws.createWorldStream({ mock: o.mock, ...buildings, memory }),
        options: () => o.world.getOptions(),
        topInset: () => o.uiRoot.querySelector('.ui-topbar')?.getBoundingClientRect().bottom ?? 64,
        version: () => o.version(),
      });
      return scene;
    }));
  return {
    get open() {
      return open;
    },
    async show() {
      const s = await load();
      open = true;
      o.world.setSuspended?.(true);
      o.worldCanvas.hidden = true;
      s.show();
    },
    hide() {
      open = false;
      scene?.hide();
      o.worldCanvas.hidden = false;
      o.world.setSuspended?.(false);
    },
    zoomBy: (f) => scene?.zoomBy(f),
    recenter: () => scene?.recenter(),
    escape: () => scene?.escape() ?? false,
    visitOwn: () => scene?.visitOwn(),
    scene: () => scene,
  };
}

/**
 * O prédio 3D (botão 3D): um terceiro canvas por cima do escritório, com o three.js carregado só na primeira vez que
 * abre. Com o 3D na tela, o escritório 2D para de desenhar.
 */
function building3dHost(o: { world: WorldApi; worldCanvas: HTMLCanvasElement; store: OfficeStore }): Building3DHost {
  let api: Building3D | null = null;
  let loading: Promise<Building3D> | null = null;
  let open = false;
  const canvas = document.createElement('canvas');
  canvas.id = 'office3d';
  canvas.hidden = true;
  o.worldCanvas.after(canvas);
  const load = (): Promise<Building3D> =>
    (loading ??= import('./world3d').then((m) => {
      api = m.createBuilding3D({
        canvas,
        store: o.store,
        onPick: (sel) => onPick(sel),
        showNames: () => o.world.getOptions().showNames,
        hidden: (id) => isHidden(id),
        // parte livre da tela: sem a barra do topo, a barra de andares, o painel lateral e o feed
        insets: () => {
          const r = (sel: string) => {
            const el = document.querySelector<HTMLElement>(sel);
            if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return null;
            return el.getBoundingClientRect();
          };
          const W = window.innerWidth;
          const H = window.innerHeight;
          const side = r('.ui-sidebar');
          const feed = r('.ui-feed');
          const drawer = r('.ui-drawer');
          return {
            left: side && side.right > 0 && side.width < W * 0.6 ? side.right : 0,
            top: Math.max(r('.ui-topbar')?.bottom ?? 0, r('.ui-view3d')?.bottom ?? 0),
            right: drawer && drawer.left < W && drawer.width < W * 0.6 ? W - drawer.left : 0,
            bottom: feed && feed.top < H && feed.width > W * 0.3 ? H - feed.top : 0,
          };
        },
      });
      return api;
    }));
  let onPick: (sel: Selection) => void = () => {};
  let isHidden: (id: string) => boolean = () => false;
  return {
    get open() {
      return open;
    },
    async show() {
      // as placas são desenhadas em textura: a fonte precisa estar carregada antes
      const [b] = await Promise.all([load(), document.fonts?.load('700 48px "Pixelify Sans"').catch(() => null)]);
      o.world.play?.stop();
      open = true;
      o.world.setSuspended?.(true);
      o.worldCanvas.hidden = true;
      b.show();
      return b;
    },
    hide() {
      open = false;
      api?.hide();
      o.worldCanvas.hidden = false;
      o.world.setSuspended?.(false);
    },
    api: () => api,
    setPick(fn) {
      onPick = fn;
    },
    setHidden(fn) {
      isHidden = fn;
    },
  };
}
