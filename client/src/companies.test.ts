import { describe, expect, it } from 'vitest';
import type { RoomInfo } from '../../shared/types';
import { COMPANIES_KEY, demoCompanies, floorsFor, loadCompanies, OTHERS_ID, parseCompanies, saveCompanies } from './companies';

const room = (path: string, slot: number): RoomInfo => ({ id: path, name: path.split('/').pop()!, path, slot, seed: slot, createdAt: 0 });

describe('empresas do prédio 3D', () => {
  it('lixo salvo vira vazio, sem quebrar', () => {
    expect(parseCompanies(null)).toEqual({ companies: [], assign: {} });
    expect(parseCompanies('{nada')).toEqual({ companies: [], assign: {} });
    expect(parseCompanies('"texto"')).toEqual({ companies: [], assign: {} });
  });

  it('limpa nomes, cores e projetos de empresas que não existem', () => {
    const s = parseCompanies(
      JSON.stringify({
        companies: [
          { id: 'a', name: '  Nuvify  ', color: '#FF0000' },
          { id: 'a', name: 'Repetida' },
          { id: 'b', name: '   ' },
          { id: OTHERS_ID, name: 'Reservado' },
          { id: 'c', name: 'x'.repeat(80), color: 'vermelho' },
        ],
        assign: { '/p/app': 'a', '/p/site': 'zzz', '/p/x': 3 },
      }),
    );
    expect(s.companies.map((c) => c.id)).toEqual(['a', 'c']);
    expect(s.companies[0]).toEqual({ id: 'a', name: 'Nuvify', color: '#FF0000' });
    expect(s.companies[1].name.length).toBe(32);
    expect(s.companies[1].color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(s.assign).toEqual({ '/p/app': 'a' });
  });

  it('cada empresa vira um andar, na ordem escolhida; projeto sem empresa vai para "Outros", no topo', () => {
    const rooms = [room('/p/site', 2), room('/p/app', 1), room('/p/blog', 3)];
    const floors = floorsFor(
      rooms,
      { companies: [{ id: 'b', name: 'B', color: '#111111' }, { id: 'a', name: 'A', color: '#222222' }], assign: { '/p/app': 'a', '/p/site': 'a' } },
      'Outros',
    );
    expect(floors.map((f) => f.name)).toEqual(['B', 'A', 'Outros']);
    expect(floors[0].rooms).toEqual([]);
    expect(floors[1].rooms.map((r) => r.path)).toEqual(['/p/app', '/p/site']);
    expect(floors[2].rooms.map((r) => r.path)).toEqual(['/p/blog']);
  });

  it('sem empresa nenhuma, um andar só com tudo; com tudo distribuído, sem "Outros"', () => {
    const rooms = [room('/p/app', 1)];
    expect(floorsFor(rooms, { companies: [], assign: {} }, 'Outros').map((f) => f.id)).toEqual([OTHERS_ID]);
    expect(floorsFor([], { companies: [], assign: {} }, 'Outros').map((f) => f.id)).toEqual([OTHERS_ID]);
    const one = floorsFor(rooms, { companies: [{ id: 'a', name: 'A', color: '#222222' }], assign: { '/p/app': 'a' } }, 'Outros');
    expect(one.map((f) => f.id)).toEqual(['a']);
  });

  it('salva e lê de volta, e avisa quem está ouvindo', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveCompanies({ companies: [{ id: 'a', name: 'A', color: '#222222' }], assign: { '/p': 'a' } }, s);
    expect(m.has(COMPANIES_KEY)).toBe(true);
    expect(loadCompanies(s).assign).toEqual({ '/p': 'a' });
  });

  it('demonstração: divide as salas entre duas empresas de exemplo', () => {
    const d = demoCompanies([room('/a', 1), room('/b', 2), room('/c', 3)]);
    expect(d.companies).toHaveLength(2);
    expect(Object.values(d.assign)).toEqual(['demo-a', 'demo-b', 'demo-a']);
  });
});
