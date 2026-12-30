// Vista 3D (botão "3D" na barra do topo): troca o escritório 2D pelo prédio em voxel, onde cada empresa é um andar.
// Aqui ficam o botão, a barra de andares (clique entra na empresa e mostra só ela; "Prédio todo" volta) e a janela "Empresas", onde a pessoa cria
// as empresas e escolhe os projetos de cada uma. A cena vem de app.ts (Building3DHost), carregada sob demanda.
import { tr } from '../../../shared/i18n';
import {
  COMPANY_COLORS,
  demoCompanies,
  loadCompanies,
  MAX_COMPANIES,
  NAME_MAX,
  newCompanyId,
  saveCompanies,
  setDemoCompanies,
  type CompaniesState,
} from '../companies';
import type { Selection } from '../world/api';
import type { Building3D, FloorSummary } from '../world3d';
import type { UiComponent, UiContext } from './context';
import { h, setAttr, setHidden, setText } from './dom';

/** Opção da lista de um projeto que cria a empresa ali mesmo. */
const NEW_COMPANY = '__nova';

export interface Building3DHost {
  readonly open: boolean;
  show(): Promise<Building3D>;
  hide(): void;
  api(): Building3D | null;
  /** Quem recebe o clique num personagem do 3D. */
  setPick(fn: (sel: Selection) => void): void;
  /** Quais agentes não aparecem (os dispensados). */
  setHidden(fn: (id: string) => boolean): void;
}

export class View3D implements UiComponent {
  readonly button: HTMLButtonElement;
  private readonly hud: HTMLElement;
  private readonly chips: HTMLElement;
  /** Volta ao prédio inteiro. */
  private readonly all: HTMLButtonElement;
  private readonly dialog: HTMLDialogElement;
  private readonly companiesEl: HTMLElement;
  private readonly projectsEl: HTMLElement;
  private busy = false;
  private wired = false;
  private floorsKey = '';
  private readonly counts = new Map<string, { el: HTMLElement; agents: HTMLElement; waiting: HTMLElement }>();

  constructor(
    private readonly ctx: UiContext,
    private readonly host: Building3DHost,
    private readonly onChange: (on: boolean) => void,
  ) {
    this.button = h('button', {
      class: 'ui-view3d-btn',
      type: 'button',
      text: '3D',
      title: tr('Ver o prédio em 3D: cada empresa é um andar'),
      attrs: { 'aria-pressed': 'false' },
      on: { click: () => void this.toggle() },
    });

    this.chips = h('div', { class: 'ui-view3d__floors', role: 'group', attrs: { 'aria-label': tr('Andares') } });
    this.all = h('button', { class: 'ui-view3d__chip', type: 'button', style: '--co:#ffd66e', text: tr('Prédio todo'), on: { click: () => this.host.api()?.enter(null) } });
    this.hud = h(
      'div',
      { class: 'ui-view3d', hidden: true },
      this.all,
      this.chips,
      h('button', { class: 'ui-btn ui-btn--sm ui-btn--primary', type: 'button', text: tr('Empresas'), on: { click: () => this.openDialog() } }),
    );

    this.companiesEl = h('div', { class: 'ui-co__list' });
    this.projectsEl = h('div', { class: 'ui-co__projects' });
    this.dialog = h(
      'dialog',
      { class: 'ui-dialog ui-co', attrs: { 'aria-labelledby': 'ui-co-title' } },
      h('div', { class: 'ui-dialog__head' }, h('h2', { text: tr('Empresas'), attrs: { id: 'ui-co-title' } })),
      h(
        'div',
        { class: 'ui-co__body' },
        h('p', { class: 'ui-muted ui-small', text: tr('Cada empresa vira um andar do prédio, de baixo para cima. Escolha de qual empresa é cada projeto; projeto sem empresa fica no andar "Outros". Fica salvo neste navegador.') }),
        h('h3', { class: 'ui-co__h', text: tr('Andares') }),
        this.companiesEl,
        h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: tr('+ Nova empresa'), on: { click: () => this.addCompany() } }),
        h('h3', { class: 'ui-co__h', text: tr('Projetos') }),
        this.projectsEl,
      ),
      h('div', { class: 'ui-co__foot' }, h('button', { class: 'ui-btn ui-btn--primary', type: 'button', text: tr('Pronto'), on: { click: () => this.dialog.close() } })),
    );
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close();
    });
    ctx.root.append(this.hud, this.dialog);
  }

  get isOpen(): boolean {
    return this.host.open;
  }

  async toggle(): Promise<void> {
    if (this.host.open) this.close();
    else await this.open();
  }

  async open(): Promise<void> {
    if (this.busy || this.host.open) return;
    this.busy = true;
    try {
      // modo demonstração sem empresas salvas: duas de exemplo, sem gravar nada
      if (this.ctx.store.mock && !loadCompanies().companies.length && this.ctx.store.snapshot) {
        setDemoCompanies(demoCompanies(this.ctx.store.snapshot.rooms));
      }
      const api = await this.host.show();
      if (!this.wired) {
        this.wired = true;
        api.onFloors((f) => this.renderFloors(f));
      }
      this.renderFloors(api.floors());
      api.setSelection(this.ctx.selection(), false);
      this.hud.hidden = false;
      this.render();
      this.button.classList.add('is-active');
      setAttr(this.button, 'aria-pressed', 'true');
      this.button.textContent = '2D';
      this.button.title = tr('Voltar ao escritório 2D');
      this.onChange(true);
      // primeira vez, sem empresas: abre a janela para criar
      if (!this.ctx.store.mock && !loadCompanies().companies.length) this.openDialog();
    } catch (err) {
      console.error('[3d] não abriu', err);
      this.ctx.announce(tr('Não deu para abrir o 3D neste navegador.'));
    } finally {
      this.busy = false;
    }
  }

  close(): void {
    if (!this.host.open) return;
    this.host.hide();
    this.hud.hidden = true;
    this.button.classList.remove('is-active');
    setAttr(this.button, 'aria-pressed', 'false');
    this.button.textContent = '3D';
    this.button.title = tr('Ver o prédio em 3D: cada empresa é um andar');
    this.onChange(false);
  }

  render(): void {
    if (!this.host.open) return;
    const bar = document.querySelector('.ui-topbar')?.getBoundingClientRect().bottom ?? 60;
    this.hud.style.top = `${Math.round(bar + 10)}px`;
  }

  /**
   * Os botões só são recriados quando os andares mudam; as contagens mudam no lugar. (Recriar a cada snapshot fazia o
   * clique se perder: o botão sumia entre apertar e soltar.)
   */
  private renderFloors(floors: FloorSummary[]): void {
    const key = JSON.stringify(floors.map((f) => [f.id, f.name, f.color, f.level]));
    if (key !== this.floorsKey) {
      this.floorsKey = key;
      this.counts.clear();
      this.chips.replaceChildren(
        ...[...floors].reverse().map((f) => {
          const agents = h('span', { class: 'ui-view3d__count', hidden: true });
          const waiting = h('span', { class: 'ui-view3d__wait', hidden: true });
          const el = h(
            'button',
            {
              class: 'ui-view3d__chip',
              type: 'button',
              style: `--co:${f.color}`,
              title: tr('{0}º andar', [f.level]),
              on: { click: () => this.host.api()?.enter(f.id) },
            },
            h('span', { class: 'ui-view3d__dot' }),
            f.name,
            agents,
            waiting,
          );
          this.counts.set(f.id, { el, agents, waiting });
          return el;
        }),
      );
    }
    const inside = this.host.api()?.inside() ?? null;
    setAttr(this.all, 'aria-pressed', inside ? 'false' : 'true');
    for (const f of floors) {
      const c = this.counts.get(f.id);
      if (!c) continue;
      setAttr(c.el, 'aria-pressed', f.id === inside ? 'true' : 'false');
      setText(c.agents, String(f.agents));
      setHidden(c.agents, !f.agents);
      setText(c.waiting, `!${f.waiting}`);
      setHidden(c.waiting, !f.waiting);
    }
  }

  // ------------------------------------------------------------------ janela "Empresas"

  private state(): CompaniesState {
    return loadCompanies();
  }

  private save(s: CompaniesState): void {
    saveCompanies(s);
    this.renderDialog();
  }

  openDialog(): void {
    this.renderDialog();
    if (!this.dialog.open) this.dialog.showModal();
  }

  /** Cria uma empresa e já deixa o nome pronto para digitar. Com `project`, ela nasce com o nome dele e já com ele dentro. */
  private addCompany(project?: { path: string; name: string }): void {
    const s = this.state();
    if (s.companies.length >= MAX_COMPANIES) return;
    const id = newCompanyId();
    const name = project?.name.trim().slice(0, NAME_MAX) || tr('Empresa {0}', [s.companies.length + 1]);
    this.save({
      companies: [...s.companies, { id, name, color: COMPANY_COLORS[s.companies.length % COMPANY_COLORS.length] }],
      assign: project ? { ...s.assign, [project.path]: id } : s.assign,
    });
    requestAnimationFrame(() => {
      const inputs = this.companiesEl.querySelectorAll<HTMLInputElement>('input.ui-co__name');
      const last = inputs[inputs.length - 1];
      last?.focus();
      last?.select();
    });
  }

  private renderDialog(): void {
    const s = this.state();
    this.companiesEl.replaceChildren(
      ...(s.companies.length
        ? [...s.companies].map((c, i) => {
            const name = h('input', { class: 'ui-co__name', type: 'text', attrs: { maxlength: NAME_MAX, 'aria-label': tr('Nome da empresa'), value: c.name } });
            name.value = c.name;
            name.addEventListener('change', () => {
              const v = name.value.trim().slice(0, NAME_MAX);
              if (!v) {
                name.value = this.state().companies.find((x) => x.id === c.id)?.name ?? c.name;
                return;
              }
              const cur = this.state();
              // sem redesenhar a janela: o nome é salvo ao sair do campo, e redesenhar perderia o clique que tirou o foco
              saveCompanies({ ...cur, companies: cur.companies.map((x) => (x.id === c.id ? { ...x, name: v } : x)) });
              for (const opt of this.projectsEl.querySelectorAll('option')) if (opt.value === c.id) opt.textContent = v;
            });
            const colors = h(
              'div',
              { class: 'ui-co__colors', role: 'group', attrs: { 'aria-label': tr('Cor') } },
              ...COMPANY_COLORS.map((col) =>
                h('button', {
                  class: `ui-co__swatch${col === c.color ? ' is-on' : ''}`,
                  type: 'button',
                  style: `background:${col}`,
                  attrs: { 'aria-label': col, 'aria-pressed': col === c.color ? 'true' : 'false' },
                  on: {
                    click: () => {
                      const cur = this.state();
                      this.save({ ...cur, companies: cur.companies.map((x) => (x.id === c.id ? { ...x, color: col } : x)) });
                    },
                  },
                }),
              ),
            );
            const move = (d: -1 | 1) => {
              const cur = this.state();
              const list = [...cur.companies];
              const j = i + d;
              if (j < 0 || j >= list.length) return;
              [list[i], list[j]] = [list[j], list[i]];
              this.save({ ...cur, companies: list });
            };
            return h(
              'div',
              { class: 'ui-co__row', style: `--co:${c.color}` },
              h('span', { class: 'ui-co__floor', text: tr('{0}º', [i + 1]) }),
              name,
              colors,
              h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: '↓', title: tr('Descer um andar'), on: { click: () => move(-1) } }),
              h('button', { class: 'ui-btn ui-btn--sm', type: 'button', text: '↑', title: tr('Subir um andar'), on: { click: () => move(1) } }),
              h('button', {
                class: 'ui-btn ui-btn--sm',
                type: 'button',
                text: tr('Remover'),
                on: {
                  click: () => {
                    const cur = this.state();
                    const assign = Object.fromEntries(Object.entries(cur.assign).filter(([, id]) => id !== c.id));
                    this.save({ companies: cur.companies.filter((x) => x.id !== c.id), assign });
                  },
                },
              }),
            );
          })
        : [h('p', { class: 'ui-muted ui-small', text: tr('Nenhuma empresa ainda. Na lista de um projeto aqui embaixo, escolha "+ Criar empresa…", ou use o botão.') })]),
    );

    const rooms = [...(this.ctx.store.snapshot?.rooms ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    // projetos que já foram de alguma empresa mas não estão abertos agora também aparecem
    const known = new Set(rooms.map((r) => r.path));
    const saved = Object.keys(s.assign).filter((p) => !known.has(p));
    const rows = [...rooms.map((r) => ({ path: r.path, name: r.name })), ...saved.map((p) => ({ path: p, name: p.split(/[\\/]/).filter(Boolean).pop() ?? p }))];
    this.projectsEl.replaceChildren(
      ...(rows.length
        ? rows.map((r) => {
            const sel = h(
              'select',
              { class: 'ui-co__select', attrs: { 'aria-label': tr('Empresa do projeto {0}', [r.name]) } },
              h('option', { text: tr('Sem empresa (Outros)'), attrs: { value: '' } }),
              ...s.companies.map((c) => h('option', { text: c.name, attrs: { value: c.id } })),
              s.companies.length < MAX_COMPANIES ? h('option', { text: tr('+ Criar empresa…'), attrs: { value: NEW_COMPANY } }) : null,
            );
            sel.value = s.assign[r.path] ?? '';
            sel.addEventListener('change', () => {
              if (sel.value === NEW_COMPANY) {
                this.addCompany(r);
                return;
              }
              const cur = this.state();
              const assign = { ...cur.assign };
              if (sel.value) assign[r.path] = sel.value;
              else delete assign[r.path];
              this.save({ ...cur, assign });
            });
            return h('label', { class: 'ui-co__project', title: r.path }, h('span', { class: 'ui-co__pname', text: r.name }), sel);
          })
        : [h('p', { class: 'ui-muted ui-small', text: tr('Nenhum projeto aberto agora. Abra o Claude Code ou o Codex num projeto e ele aparece aqui.') })]),
    );
  }
}
