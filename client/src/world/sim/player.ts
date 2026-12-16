// O meu personagem no meu próprio escritório (modo Jogar): o mesmo "visitante" do `Sim` (sim/visitor.ts: anda com o
// teclado com colisão ou com um clique pelo A*, entra e sai pelo elevador), mais o que dá para fazer com a tecla E:
// falar com um agente (ele vira e acena; a cena abre o painel dele, onde se manda mensagem e se aprova pedido), pegar
// café ou água, sentar num sofá, poltrona, pufe, banco ou cadeira do café e sair pelo elevador. Regras puras: quem
// chama passa o `Sim` (sem DOM).
import type { AgentInfo, AgentStatus } from '../../../../shared/types';
import type { AppearanceParts } from '../../../../shared/appearance';
import { hash32 } from '../../../../shared/hash';
import { tr } from '../../../../shared/i18n';
import type { HeldItem } from '../../art/api';
import { TILE } from '../constants';
import { RECEPTION_ID } from '../layout/core';
import type { SpotDef, SpotKind } from '../layout/types';
import { canStand, EXIT_RADIUS, tileAt } from './visitor';
import { facing, type Character } from './character';
import type { Sim } from './sim';

/** Id do meu personagem no modo Jogar (o mesmo slot do visitante do `Sim`). */
export const PLAYER_ID = 'jogar:eu';
/** Cor do cordão do crachá "VOCÊ". */
export const PLAYER_LANYARD = '#7fd4ff';

/** Até onde (tiles) um agente, uma máquina ou um assento fica "perto" para a tecla E. */
export const TALK_RADIUS = 1.8;
export const USE_RADIUS = 1.5;

/** Quanto tempo (ms) dura o gesto de beber e o aceno da conversa. */
const DRINK_MS = 2600;
const WAVE_MS = 2600;

const SEAT_KINDS: readonly SpotKind[] = ['sofa', 'armchair', 'beanbag', 'bench', 'cafe_seat'];
const GRAB: Partial<Record<SpotKind, HeldItem>> = { coffee: 'coffee', water: 'water', fridge: 'water', snack: 'popcorn' };

/** O que a tecla E faria agora (a dica que aparece sobre a cabeça). */
export type PlayerAction =
  | { kind: 'talk'; id: string; name: string; status: AgentStatus }
  | { kind: 'grab'; item: HeldItem; spotId: string }
  | { kind: 'sit'; spotId: string }
  | { kind: 'stand' }
  | { kind: 'exit' };

/** O que a cena precisa saber depois do E. */
export type PlayerResult = { kind: 'talk'; id: string } | { kind: 'exit' } | { kind: 'done' } | null;

/** Estado do modo Jogar que não cabe no `Character`. */
export interface PlayerState {
  /** O que leva na mão (café, água, pipoca) até soltar com E longe de tudo... ou sair. */
  carry: HeldItem;
  /** Até quando o gesto atual (beber) segura a pose parada. */
  actUntil: number;
  /** Assento em que está sentado. */
  seat: string | null;
}

export function newPlayerState(): PlayerState {
  return { carry: 'none', actUntil: 0, seat: null };
}

/** O meu personagem como agente do `Sim` (só para desenhar). */
export function playerInfo(me: { name: string; look: 'f' | 'm'; parts?: AppearanceParts }, now: number): AgentInfo {
  return {
    id: PLAYER_ID,
    kind: 'main',
    provider: 'claude',
    roomId: RECEPTION_ID,
    name: me.name,
    look: me.look,
    ...(me.parts && Object.keys(me.parts).length ? { parts: me.parts } : {}),
    role: tr('Você'),
    sessionId: PLAYER_ID,
    account: '',
    status: 'idle',
    recent: [],
    tasks: [],
    startedAt: now,
    lastEventAt: now,
    statusSince: now,
    stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
    seed: hash32(`${PLAYER_ID}:${me.name}`),
  };
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** O agente mais perto que dá para chamar (visível, no chão do prédio, sem estar saindo). */
function nearestAgent(sim: Sim, p: Character): Character | null {
  let best: Character | null = null;
  let bestD = TALK_RADIUS * TILE;
  for (const ch of sim.chars.values()) {
    if (ch.gone || ch.leaving || ch.inside || !ch.visible || ch.alpha < 0.5) continue;
    const d = dist(ch.x, ch.y, p.x, p.y);
    if (d <= bestD) {
      best = ch;
      bestD = d;
    }
  }
  return best;
}

/** O spot mais perto (de um dos tipos) a até `USE_RADIUS` tiles, livre para mim. */
function nearestSpot(sim: Sim, p: Character, kinds: readonly SpotKind[], free: boolean): SpotDef | null {
  const t = tileAt(p.x, p.y);
  let best: SpotDef | null = null;
  let bestD = USE_RADIUS;
  for (const k of kinds) {
    for (const s of sim.spots.ofKind(k)) {
      if (free && !sim.spots.isFree(s.id, PLAYER_ID)) continue;
      const d = Math.hypot(s.tx - t.x, s.ty - t.y);
      if (d <= bestD) {
        best = s;
        bestD = d;
      }
    }
  }
  return best;
}

/** O que a tecla E faria agora (null: nada por perto). Ordem: levantar, falar, sair, pegar, sentar. */
export function playerAction(sim: Sim, st: PlayerState): PlayerAction | null {
  const p = sim.visitor;
  if (!p || p.id !== PLAYER_ID || sim.visitorBusy) return null;
  if (st.seat) return { kind: 'stand' };
  const ag = nearestAgent(sim, p);
  if (ag) return { kind: 'talk', id: ag.id, name: ag.info.name, status: ag.info.status };
  if (sim.visitorElevator()) return { kind: 'exit' };
  const grab = nearestSpot(sim, p, Object.keys(GRAB) as SpotKind[], false);
  if (grab) return { kind: 'grab', item: GRAB[grab.kind] ?? 'coffee', spotId: grab.id };
  const seat = nearestSpot(sim, p, SEAT_KINDS, true);
  if (seat) return { kind: 'sit', spotId: seat.id };
  return null;
}

/** Texto da dica para uma ação (sem a tecla). */
export function actionLabel(a: PlayerAction): string {
  switch (a.kind) {
    case 'talk':
      return a.status === 'waiting' ? tr('Ver o pedido de {0}', [a.name]) : tr('Falar com {0}', [a.name]);
    case 'grab':
      return a.item === 'coffee' ? tr('Pegar um café') : a.item === 'popcorn' ? tr('Pegar um lanche') : tr('Pegar água');
    case 'sit':
      return tr('Sentar');
    case 'stand':
      return tr('Levantar');
    case 'exit':
      return tr('Sair pelo elevador');
  }
}

/** Levanta do assento para um tile livre ao lado (de frente, se der). */
export function standUp(sim: Sim, st: PlayerState): void {
  const p = sim.visitor;
  if (!p || !st.seat) return;
  const s = sim.spots.get(st.seat);
  sim.spots.release(st.seat, PLAYER_ID);
  st.seat = null;
  p.seated = false;
  p.sortY = null;
  p.atSpot = null;
  if (!s) return;
  const order: readonly [number, number][] = [
    [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];
  const front: [number, number] = s.dir === 'up' ? [0, -1] : s.dir === 'left' ? [-1, 0] : s.dir === 'right' ? [1, 0] : [0, 1];
  for (const [dx, dy] of [front, ...order]) {
    const tx = s.tx + dx;
    const ty = s.ty + dy;
    const x = tx * TILE + TILE / 2;
    const y = ty * TILE + TILE - 3;
    if (canStand(sim.building.grid, x, y)) {
      p.x = x;
      p.y = y;
      p.tx = tx;
      p.ty = ty;
      break;
    }
  }
  p.setPose('stand', st.carry);
}

/** A tecla E: faz a ação de agora e diz à cena o que abrir. */
export function playerUse(sim: Sim, st: PlayerState, now: number, onExit: () => void): PlayerResult {
  const p = sim.visitor;
  const a = playerAction(sim, st);
  if (!p || !a) {
    // longe de tudo, com algo na mão: guarda (some da mão)
    if (p && st.carry !== 'none' && !sim.visitorBusy) {
      st.carry = 'none';
      p.setPose('stand');
      return { kind: 'done' };
    }
    return null;
  }
  switch (a.kind) {
    case 'stand':
      standUp(sim, st);
      return { kind: 'done' };
    case 'talk': {
      const ag = sim.chars.get(a.id);
      if (ag) {
        // quem está sentado trabalhando não se vira (a cadeira fica de costas); acena de onde está
        if (!ag.seated && !ag.step) ag.dir = facing(ag.x, ag.y, p.x, p.y);
        ag.chatEmoji = '👋';
        ag.chatUntil = now + WAVE_MS;
        p.dir = facing(p.x, p.y, ag.x, ag.y);
      }
      p.chatEmoji = '👋';
      p.chatUntil = now + WAVE_MS;
      return { kind: 'talk', id: a.id };
    }
    case 'grab': {
      const s = sim.spots.get(a.spotId);
      if (s) p.dir = facing(p.x, p.y, s.x, s.y - TILE / 2);
      st.carry = a.item;
      st.actUntil = now + DRINK_MS;
      p.setPose(a.item === 'popcorn' ? 'stand' : 'drink', a.item);
      return { kind: 'done' };
    }
    case 'sit': {
      const s = sim.spots.get(a.spotId);
      if (!s || !sim.spots.reserve(s.id, PLAYER_ID)) return null;
      p.queue.length = 0;
      p.step = null;
      p.tx = s.tx;
      p.ty = s.ty;
      p.x = s.x;
      p.y = s.y;
      p.dir = s.dir;
      p.atSpot = s.id;
      p.seated = true;
      p.sortY = s.sortY ?? null;
      st.seat = s.id;
      p.setPose('sit', st.carry);
      return { kind: 'done' };
    }
    case 'exit':
      st.carry = 'none';
      return sim.visitorExit(onExit) ? { kind: 'exit' } : null;
  }
}

/**
 * Antes do passo do visitante: sentado, o teclado levanta; parado, segura o gesto (beber) e o que leva na mão.
 * Devolve true quando o `Sim` não deve mexer no personagem neste frame.
 */
export function playerHold(sim: Sim, st: PlayerState, now: number): boolean {
  const p = sim.visitor;
  if (!p || p.id !== PLAYER_ID) return false;
  const moving = !!(sim.visitorIntent.dx || sim.visitorIntent.dy) || !!p.step || p.queue.length > 0;
  if (st.seat) {
    if (moving && !p.leaving) {
      standUp(sim, st);
      return false;
    }
    p.setPose('sit', st.carry);
    return true;
  }
  if (!moving && now < st.actUntil) return true;
  return false;
}
