// Empresas do prédio 3D: cada empresa é um andar, e a pessoa escolhe quais projetos (salas) são de cada uma. Fica
// salvo neste navegador ('nuvilandia:empresas'). Projeto sem empresa vai para o andar "Outros", no topo.
import type { RoomInfo } from '../../shared/types';

export const COMPANIES_KEY = 'nuvilandia:empresas';
export const OTHERS_ID = '__outros';
export const NAME_MAX = 32;
export const MAX_COMPANIES = 12;

/** Cores das empresas (faixa do andar, placa e tapetes). */
export const COMPANY_COLORS = ['#7fd4ff', '#f28fb8', '#ffd66e', '#8fe3a8', '#b79cff', '#ff9f6e', '#6ee0d4', '#ff7a8a'] as const;

export interface Company {
  id: string;
  name: string;
  color: string;
}

export interface CompaniesState {
  /** Do térreo para cima: a primeira empresa fica no 1º andar. */
  companies: Company[];
  /** Caminho do projeto (RoomInfo.path) -> id da empresa. */
  assign: Record<string, string>;
}

export interface Floor {
  /** Id da empresa, ou OTHERS_ID. */
  id: string;
  name: string;
  color: string;
  rooms: RoomInfo[];
}

export const emptyCompanies = (): CompaniesState => ({ companies: [], assign: {} });

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Lê o que está salvo; qualquer coisa estranha vira vazio (nunca quebra a página). */
export function parseCompanies(raw: string | null): CompaniesState {
  if (!raw) return emptyCompanies();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyCompanies();
  }
  if (!data || typeof data !== 'object') return emptyCompanies();
  const d = data as { companies?: unknown; assign?: unknown };
  const companies: Company[] = [];
  const seen = new Set<string>();
  if (Array.isArray(d.companies)) {
    for (const c of d.companies) {
      if (!c || typeof c !== 'object') continue;
      const { id, name, color } = c as Record<string, unknown>;
      if (typeof id !== 'string' || !id || id === OTHERS_ID || seen.has(id)) continue;
      const nm = typeof name === 'string' ? name.trim().slice(0, NAME_MAX) : '';
      if (!nm) continue;
      seen.add(id);
      companies.push({ id, name: nm, color: isColor(color) ? color : COMPANY_COLORS[companies.length % COMPANY_COLORS.length] });
      if (companies.length >= MAX_COMPANIES) break;
    }
  }
  const assign: Record<string, string> = {};
  if (d.assign && typeof d.assign === 'object') {
    for (const [path, id] of Object.entries(d.assign as Record<string, unknown>)) {
      if (typeof id === 'string' && seen.has(id)) assign[path] = id;
    }
  }
  return { companies, assign };
}

type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
const listeners = new Set<(s: CompaniesState) => void>();
let override: CompaniesState | null = null;

function storage(): Store {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadCompanies(s: Store = storage()): CompaniesState {
  if (override) return override;
  try {
    return parseCompanies(s?.getItem(COMPANIES_KEY) ?? null);
  } catch {
    return emptyCompanies();
  }
}

export function saveCompanies(state: CompaniesState, s: Store = storage()): void {
  override = null;
  try {
    s?.setItem(COMPANIES_KEY, JSON.stringify(state));
  } catch {
    // sem localStorage: vale só até recarregar
    override = state;
  }
  for (const cb of listeners) cb(state);
}

/** Modo demonstração: empresas de exemplo, sem salvar nada. */
export function setDemoCompanies(state: CompaniesState | null): void {
  override = state;
  for (const cb of listeners) cb(loadCompanies());
}

export function onCompaniesChange(cb: (s: CompaniesState) => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function newCompanyId(): string {
  return `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/**
 * Os andares do prédio, do 1º para cima: as empresas na ordem escolhida (mesmo sem salas, para o andar existir) e,
 * se houver projetos sem empresa, o andar "Outros" por último.
 */
export function floorsFor(rooms: readonly RoomInfo[], state: CompaniesState, othersName: string): Floor[] {
  const byId = new Map<string, Floor>(state.companies.map((c) => [c.id, { id: c.id, name: c.name, color: c.color, rooms: [] }]));
  const others: RoomInfo[] = [];
  const sorted = [...rooms].sort((a, b) => a.slot - b.slot || a.name.localeCompare(b.name));
  for (const r of sorted) {
    const floor = byId.get(state.assign[r.path] ?? '');
    if (floor) floor.rooms.push(r);
    else others.push(r);
  }
  const floors = [...byId.values()];
  if (others.length || !floors.length) floors.push({ id: OTHERS_ID, name: othersName, color: '#c9d3e6', rooms: others });
  return floors;
}

/** Empresas de exemplo para o modo demonstração: as salas divididas entre duas. */
export function demoCompanies(rooms: readonly RoomInfo[]): CompaniesState {
  const companies: Company[] = [
    { id: 'demo-a', name: 'Pixel Labs', color: '#7fd4ff' },
    { id: 'demo-b', name: 'Studio Aurora', color: '#f28fb8' },
  ];
  const assign: Record<string, string> = {};
  [...rooms]
    .sort((a, b) => a.slot - b.slot)
    .forEach((r, i) => {
      if (i < 6) assign[r.path] = i % 2 ? 'demo-b' : 'demo-a';
    });
  return { companies, assign };
}
