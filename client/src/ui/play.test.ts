import { describe, expect, it } from 'vitest';
import { loadProfile, ME_KEY, saveProfile, shouldOnboard } from './play';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('perfil do modo Jogar', () => {
  it('sem nada salvo (ou lixo), null: a primeira vez abre "Meu personagem"', () => {
    const s = mem();
    expect(loadProfile(s)).toBeNull();
    s.setItem(ME_KEY, '{nada');
    expect(loadProfile(s)).toBeNull();
    s.setItem(ME_KEY, JSON.stringify({ name: '   ', look: 'm' }));
    expect(loadProfile(s)).toBeNull();
    expect(loadProfile(null)).toBeNull();
  });

  it('salva e lê de volta; nome aparado e cortado, look desconhecido vira f', () => {
    const s = mem();
    saveProfile(s, { name: 'Alexandre', look: 'm', parts: { skin: '#ffe2cc' } as never });
    expect(loadProfile(s)).toEqual({ name: 'Alexandre', look: 'm', parts: { skin: '#ffe2cc' } });
    s.setItem(ME_KEY, JSON.stringify({ name: `  ${'x'.repeat(80)}  `, look: '?' }));
    const p = loadProfile(s)!;
    expect(p.look).toBe('f');
    expect(p.name.length).toBeLessThanOrEqual(24);
  });
});

describe('boas-vindas: criar o personagem ao abrir pela primeira vez', () => {
  const base = { hasProfile: false, hasPlay: true, mock: false, skipped: false };
  it('sem personagem, abre', () => expect(shouldOnboard(base)).toBe(true));
  it('já tem personagem, não abre', () => expect(shouldOnboard({ ...base, hasProfile: true })).toBe(false));
  it('modo demonstração (?mock=1), não abre', () => expect(shouldOnboard({ ...base, mock: true })).toBe(false));
  it('pediu "Depois" nesta aba, não abre', () => expect(shouldOnboard({ ...base, skipped: true })).toBe(false));
  it('sem o modo Jogar, não abre', () => expect(shouldOnboard({ ...base, hasPlay: false })).toBe(false));
});
