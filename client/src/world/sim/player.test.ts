import { describe, expect, it } from 'vitest';
import { actionLabel, PLAYER_ID, playerInfo } from './player';

describe('modo Jogar (puro)', () => {
  it('o meu personagem tem id próprio, papel "Você" e semente pelo nome', () => {
    const a = playerInfo({ name: 'Alê', look: 'f' }, 1000);
    const b = playerInfo({ name: 'Alê', look: 'f' }, 2000);
    expect(a.id).toBe(PLAYER_ID);
    expect(a.role).toBe('Você');
    expect(a.seed).toBe(b.seed);
    expect(playerInfo({ name: 'Outro', look: 'f' }, 1000).seed).not.toBe(a.seed);
  });

  it('a dica muda quando o agente espera por você', () => {
    expect(actionLabel({ kind: 'talk', id: 'x', name: 'Ana', status: 'working' })).toBe('Falar com Ana');
    expect(actionLabel({ kind: 'talk', id: 'x', name: 'Ana', status: 'waiting' })).toBe('Ver o pedido de Ana');
    expect(actionLabel({ kind: 'grab', item: 'coffee', spotId: 's' })).toBe('Pegar um café');
    expect(actionLabel({ kind: 'exit' })).toBe('Sair pelo elevador');
  });
});
