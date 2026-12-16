// Modo Jogar: o meu personagem dentro do meu escritório. Botão no topo (e tecla J) entra e sai; WASD ou setas andam
// (Shift corre), um clique no chão leva até lá e a tecla E interage com o que está perto (falar com um agente abre o
// painel dele, onde se manda mensagem e se aprova pedido; pegar café ou água; sentar; sair pelo elevador). O nome e a
// aparência ficam neste navegador ('nuvilandia:me') e mudam na janela "Meu personagem".
import { NAME_MAX, type AppearanceParts } from '../../../shared/appearance';
import { tr } from '../../../shared/i18n';
import type { Appearance } from '../art/api';
import { intentFrom, moveKeyOf } from '../world/city/input';
import { modalOpen } from '../world/input';
import { AppearanceFields } from './appearance-fields';
import type { UiContext } from './context';
import { h, iconButton, setAttr } from './dom';
import { pixelIcon } from './icons';
import { safeLocalStorage } from './prefs';
import { draftAppearance, fullParts } from './world/world-model';

export const ME_KEY = 'nuvilandia:me';

export interface PlayerProfile {
  name: string;
  look: 'f' | 'm';
  parts?: AppearanceParts;
}

/** Controle de videogame em pixels (botão Jogar). */
const PLAY_ICON = pixelIcon([
  '..........',
  '.########.',
  '##.####..#',
  '#...##.#.#',
  '##.####..#',
  '##########',
  '###....###',
  '.##....##.',
]);

/** O perfil salvo neste navegador, ou null (primeira vez: abre "Meu personagem"). */
export function loadProfile(storage: Pick<Storage, 'getItem'> | null): PlayerProfile | null {
  try {
    const raw = storage?.getItem(ME_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<PlayerProfile>;
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, NAME_MAX) : '';
    if (!name) return null;
    const look = o.look === 'm' ? 'm' : 'f';
    const parts = o.parts && typeof o.parts === 'object' ? o.parts : undefined;
    return { name, look, ...(parts ? { parts } : {}) };
  } catch {
    return null;
  }
}

export function saveProfile(storage: Pick<Storage, 'setItem'> | null, p: PlayerProfile): void {
  try {
    storage?.setItem(ME_KEY, JSON.stringify(p));
  } catch {
    // sem localStorage: vale só nesta aba
  }
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ''));
}

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export class PlayControls {
  readonly button: HTMLButtonElement;
  private readonly hintEl: HTMLElement;
  private readonly barEl: HTMLElement;
  private readonly dialog: HTMLDialogElement;
  private readonly fields = new AppearanceFields();
  private readonly nameInput: HTMLInputElement;
  private readonly lookBtns: Record<'f' | 'm', HTMLButtonElement>;
  private look: 'f' | 'm' = 'f';
  private profile: PlayerProfile | null;
  private readonly keys = new Set<string>();
  private shift = false;
  private raf = 0;
  /** Depois de salvar na janela, entra no jogo. */
  private startAfterSave = false;

  constructor(private readonly ctx: UiContext) {
    const storage = safeLocalStorage();
    this.profile = loadProfile(storage);
    this.button = iconButton(PLAY_ICON, tr('Jogar: andar pelo escritório com o seu personagem (J)'), () => this.toggle(), 'ui-btn-play');
    setAttr(this.button, 'aria-pressed', 'false');
    this.button.hidden = !ctx.world.play;

    this.hintEl = h('div', { class: 'ui-play-hint', hidden: true, attrs: { 'aria-hidden': 'true' } });
    const edit = h('button', { class: 'ui-link-btn', type: 'button', text: tr('Meu personagem'), on: { click: () => this.openDialog(false) } });
    const leave = h('button', { class: 'ui-link-btn', type: 'button', text: tr('Parar de jogar'), on: { click: () => this.stop() } });
    this.barEl = h(
      'div',
      { class: 'ui-play-bar', hidden: true, role: 'status' },
      h('strong', { text: tr('Jogando') }),
      h('span', {}, h('kbd', { class: 'ui-kbd', text: 'WASD' }), ' ', tr('andar'), ' · ', h('kbd', { class: 'ui-kbd', text: 'Shift' }), ' ', tr('correr')),
      h('span', {}, h('kbd', { class: 'ui-kbd', text: 'E' }), ' ', tr('interagir')),
      h('span', {}, h('kbd', { class: 'ui-kbd', text: 'J' }), ' ', tr('sair')),
      edit,
      leave,
    );

    // Janela "Meu personagem": nome, jeito (f/m) e as peças, com a prévia.
    this.nameInput = h('input', { class: 'ui-char__name', type: 'text', attrs: { maxlength: NAME_MAX, autocomplete: 'off', spellcheck: 'false' } });
    const lookBtn = (v: 'f' | 'm', label: string) =>
      h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: label, on: { click: () => this.setLook(v) } });
    this.lookBtns = { f: lookBtn('f', tr('Feminino')), m: lookBtn('m', tr('Masculino')) };
    const roll = h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('Sortear'), on: { click: () => this.fields.set(draftAppearance(this.look, undefined, randomSeed())) } });
    const save = h('button', { class: 'ui-btn ui-btn--primary', type: 'button', text: tr('Salvar'), on: { click: () => this.save() } });
    const cancel = h('button', { class: 'ui-btn', type: 'button', text: tr('Cancelar'), on: { click: () => this.dialog.close() } });
    this.dialog = h(
      'dialog',
      { class: 'ui-dialog ui-play-dialog', attrs: { 'aria-labelledby': 'ui-play-title' } },
      h('div', { class: 'ui-dialog__head' }, h('h2', { text: tr('Meu personagem'), attrs: { id: 'ui-play-title' } })),
      h(
        'div',
        { class: 'ui-char' },
        h(
          'div',
          { class: 'ui-char__top' },
          this.fields.preview,
          h(
            'div',
            { class: 'ui-char__head' },
            h('label', { class: 'ui-char__label' }, h('span', { text: tr('Nome') }), this.nameInput),
            h('div', { class: 'ui-play-look' }, this.lookBtns.f, this.lookBtns.m, roll),
          ),
        ),
        h('p', { class: 'ui-muted ui-small', text: tr('Fica salvo neste navegador. Só você vê o seu personagem.') }),
        this.fields.groups,
        h('div', { class: 'ui-char__actions' }, save, cancel),
      ),
    );
    this.dialog.addEventListener('close', () => {
      this.startAfterSave = false;
    });

    ctx.root.append(this.hintEl, this.barEl, this.dialog);
    ctx.world.play?.onChange((on) => this.onChange(on));
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => this.onKey(e, true), true);
      window.addEventListener('keyup', (e) => this.onKey(e, false), true);
      window.addEventListener('blur', () => this.clearKeys());
    }
  }

  get active(): boolean {
    return !!this.ctx.world.play?.active;
  }

  toggle(): void {
    if (this.active) this.stop();
    else this.start();
  }

  start(): void {
    const play = this.ctx.world.play;
    if (!play) return;
    if (this.ctx.store.replaying) {
      this.ctx.announce(tr('Saia do timelapse para jogar.'));
      return;
    }
    if (!this.profile) {
      this.openDialog(true);
      return;
    }
    if (!play.start(this.profile)) this.ctx.announce(tr('Não deu para entrar no escritório agora.'));
  }

  stop(): void {
    this.ctx.world.play?.stop();
  }

  private onChange(on: boolean): void {
    setAttr(this.button, 'aria-pressed', on ? 'true' : 'false');
    this.button.classList.toggle('is-active', on);
    this.barEl.hidden = !on;
    this.clearKeys();
    if (on) {
      this.ctx.announce(tr('Você entrou no escritório. WASD ou setas para andar, E para interagir.'));
      this.loop();
    } else {
      cancelAnimationFrame(this.raf);
      this.hintEl.hidden = true;
    }
  }

  /** A dica "E · Falar com Ana" acompanha a cabeça do personagem. */
  private loop(): void {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      const hint = this.ctx.world.play?.hint() ?? null;
      if (!hint) this.hintEl.hidden = true;
      else {
        if (this.hintEl.dataset.text !== hint.text) {
          this.hintEl.dataset.text = hint.text;
          this.hintEl.replaceChildren(h('kbd', { class: 'ui-kbd', text: 'E' }), ' ', hint.text);
        }
        const r = this.ctx.root.getBoundingClientRect();
        const c = (document.getElementById('world') as HTMLCanvasElement | null)?.getBoundingClientRect();
        this.hintEl.style.left = `${(c?.left ?? 0) - r.left + hint.x}px`;
        this.hintEl.style.top = `${(c?.top ?? 0) - r.top + hint.y - 30}px`;
        this.hintEl.hidden = false;
      }
      if (this.active) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private clearKeys(): void {
    this.keys.clear();
    this.shift = false;
    this.ctx.world.play?.setIntent({ dx: 0, dy: 0, run: false });
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const play = this.ctx.world.play;
    if (!play) return;
    if (isTyping(e.target) || this.dialog.open) return;
    // cidade do World na tela: o teclado é dela
    if ((document.getElementById('world') as HTMLElement | null)?.hidden) return;
    if (down && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'j' || e.key === 'J')) {
      if (modalOpen(e.target as HTMLElement | null)) return;
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
      return;
    }
    if (!play.active) return;
    if (e.key === 'Shift') this.shift = down;
    const mk = moveKeyOf(e);
    if (mk) {
      if (down && (modalOpen(e.target as HTMLElement | null) || e.ctrlKey || e.metaKey || e.altKey)) return;
      e.preventDefault();
      e.stopPropagation();
      if (down) this.keys.add(mk);
      else this.keys.delete(mk);
    } else if (down && !e.repeat && (e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (modalOpen(e.target as HTMLElement | null)) return;
      e.preventDefault();
      e.stopPropagation();
      play.use();
      return;
    } else if (e.key !== 'Shift') return;
    play.setIntent(intentFrom(this.keys, this.shift || e.shiftKey));
  }

  private setLook(v: 'f' | 'm'): void {
    this.look = v;
    for (const k of ['f', 'm'] as const) setAttr(this.lookBtns[k], 'aria-pressed', k === v ? 'true' : 'false');
    const a = this.fields.value;
    if (a) this.fields.set({ ...a, look: v } satisfies Appearance);
  }

  openDialog(thenStart: boolean): void {
    const p = this.profile;
    this.nameInput.value = p?.name ?? tr('Eu');
    this.setLook(p?.look ?? 'f');
    this.fields.set(p ? draftAppearance(p.look, p.parts) : draftAppearance(this.look, undefined, randomSeed()));
    this.dialog.showModal();
    this.startAfterSave = thenStart;
    this.nameInput.focus();
    this.nameInput.select();
  }

  private save(): void {
    const name = this.nameInput.value.trim().slice(0, NAME_MAX);
    if (!name) {
      this.nameInput.focus();
      return;
    }
    const a = this.fields.value;
    this.profile = { name, look: this.look, ...(a ? { parts: fullParts(a) } : {}) };
    saveProfile(safeLocalStorage(), this.profile);
    const thenStart = this.startAfterSave;
    this.dialog.close();
    // já jogando: entra de novo com a aparência nova
    if (this.active) {
      this.stop();
      this.ctx.world.play?.start(this.profile);
    } else if (thenStart) this.start();
  }
}

