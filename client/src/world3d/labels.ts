// Etiquetas da vista 3D (nomes, placas das salas, balões), num canvas 2D por cima da cena: as mesmas cores e formas do
// escritório 2D (render/overlay.ts), sempre nítidas e do mesmo tamanho na tela.
import type { AccountInfo } from '../../../shared/types';
import type { RoomActivity } from '../world/sim/behavior';

const UI = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
const NAME = `600 11px ${UI}`;
const CHIP = `700 8px ${UI}`;
const ROOM = `700 12px ${UI}`;
const BUBBLE = `500 11.5px ${UI}`;
const SIGN = `700 16px "Pixelify Sans", ${UI}`;
const ACTIVITY: Record<RoomActivity, string> = { busy: '#5ee08a', waiting: '#ffa94d', rest: '#8a93a6', empty: '#4a5162' };

export class Labels {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private taken: number[] = [];

  constructor(after: HTMLCanvasElement) {
    this.canvas.id = 'office3d-labels';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.hidden = true;
    after.after(this.canvas);
  }

  begin(w: number, h: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'left';
    this.taken.length = 0;
  }

  private free(x: number, y: number, w: number, h: number): boolean {
    const t = this.taken;
    for (let i = 0; i < t.length; i += 4) if (x < t[i] + t[i + 2] && x + w > t[i] && y < t[i + 1] + t[i + 3] && y + h > t[i + 1]) return false;
    return true;
  }

  private width(font: string, text: string): number {
    this.ctx.font = font;
    return this.ctx.measureText(text).width;
  }

  private fit(font: string, text: string, max: number): string {
    if (this.width(font, text) <= max) return text;
    let t = text;
    while (t.length > 1 && this.width(font, `${t}…`) > max) t = t.slice(0, -1);
    return `${t}…`;
  }

  private pill(x: number, y: number, w: number, h: number, r: number, fill: string): void {
    this.ctx.fillStyle = fill;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, r);
    this.ctx.fill();
  }

  /** Nome do personagem, com a bolinha da conta. `force` desenha mesmo por cima de outra etiqueta. */
  name(text: string, acc: AccountInfo | undefined, cx: number, y0: number, tone: 'normal' | 'selected' | 'wait', force: boolean): void {
    const { ctx } = this;
    const chip = acc ? 13 : 0;
    const w = Math.round(this.width(NAME, text) + 10 + chip);
    const h = 16;
    const x = Math.round(cx - w / 2);
    const y = Math.round(y0);
    if (!force && !this.free(x, y, w, h)) return;
    this.taken.push(x, y, w, h);
    this.pill(x, y, w, h, 8, tone === 'selected' ? 'rgba(18,96,140,0.95)' : tone === 'wait' ? 'rgba(120,78,0,0.92)' : 'rgba(22,26,38,0.82)');
    if (acc) {
      const codex = acc.provider === 'codex';
      this.pill(x + 3, y + 3, 10, 10, codex ? 2 : 5, codex ? '#161b26' : acc.color);
      if (codex) {
        ctx.strokeStyle = acc.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 3.75, y + 3.75, 8.5, 8.5);
      }
      ctx.font = CHIP;
      ctx.textAlign = 'center';
      ctx.fillStyle = codex ? acc.color : light(acc.color) ? '#1d2330' : '#ffffff';
      ctx.fillText(acc.short.slice(0, 1), x + 8, y + h / 2 + 0.5);
      ctx.textAlign = 'left';
    }
    ctx.font = NAME;
    ctx.fillStyle = '#f5f7fb';
    ctx.fillText(text, x + 5 + chip, y + h / 2 + 0.5);
  }

  /** Placa da sala: faixa de estado, nome, contas e quantos agentes. */
  room(name: string, activity: RoomActivity, accounts: readonly AccountInfo[], count: number, cx: number, cy: number, max: number, now: number): void {
    const { ctx } = this;
    const cw = count ? this.width(NAME, String(count)) + 14 : 0;
    const dots = max > 110 ? accounts : [];
    const text = this.fit(ROOM, name, Math.max(24, Math.min(180, max - 18 - dots.length * 10 - cw)));
    const tw = this.width(ROOM, text);
    const w = Math.round(tw + 18 + dots.length * 10 + cw);
    const h = 22;
    const x = Math.round(cx - w / 2);
    const y = Math.round(cy - h / 2);
    this.taken.push(x, y, w, h);
    this.pill(x, y + 2, w, h, 7, 'rgba(16,20,32,0.28)');
    this.pill(x, y, w, h, 7, 'rgba(22,27,40,0.9)');
    const wave = 0.5 + 0.5 * Math.sin(now / (activity === 'waiting' ? 160 : 450));
    ctx.globalAlpha = activity === 'waiting' ? 0.45 + 0.55 * wave : activity === 'busy' ? 0.75 + 0.25 * wave : 1;
    ctx.fillStyle = ACTIVITY[activity];
    ctx.beginPath();
    ctx.roundRect(x, y, 5, h, [7, 0, 0, 7]);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = ROOM;
    ctx.fillStyle = activity === 'rest' ? '#aab2c2' : '#f3f5fa';
    ctx.fillText(text, x + 10, y + h / 2 + 1);
    let dx = x + 18 + tw;
    for (const a of dots) {
      this.pill(dx - 0.5, y + h / 2 - 3.5, 7, 7, a.provider === 'codex' ? 1 : 3.5, a.color);
      dx += 10;
    }
    if (count) {
      this.pill(dx - 2, y + 4, cw - 4, h - 8, 5, 'rgba(255,255,255,0.14)');
      ctx.font = NAME;
      ctx.fillStyle = '#dfe5f2';
      ctx.fillText(String(count), dx + 3, y + h / 2 + 0.5);
    }
  }

  /** Balão sobre a cabeça (atividade, ou o amarelo de quem precisa de você). */
  bubble(icon: string, text: string, alert: boolean, cx: number, bottom: number): void {
    const { ctx } = this;
    const lead = icon ? this.width(BUBBLE, icon) + 4 : 0;
    const t = this.fit(BUBBLE, text, (alert ? 300 : 200) - lead);
    const w = Math.round(this.width(BUBBLE, t) + lead + 14);
    const h = 21;
    const x = Math.round(cx - w / 2);
    let y = Math.round(bottom - h - 5);
    if (!this.free(x, y, w, h)) {
      if (!alert) return;
      if (this.free(x, y - h - 6, w, h)) y -= h + 6;
    }
    this.taken.push(x, y, w, h);
    this.pill(x, y + 2, w, h, 7, 'rgba(16,20,32,0.22)');
    const bg = alert ? '#ffcf4a' : '#fffdf8';
    this.pill(x, y, w, h, 7, bg);
    ctx.beginPath();
    ctx.moveTo(cx - 4, y + h - 0.5);
    ctx.lineTo(cx + 4, y + h - 0.5);
    ctx.lineTo(cx, y + h + 4);
    ctx.fill();
    ctx.font = BUBBLE;
    ctx.fillStyle = alert ? '#3b2a00' : '#232a36';
    if (icon) ctx.fillText(icon, x + 7, y + h / 2 + 1);
    ctx.fillText(t, x + 7 + lead, y + h / 2 + 1);
  }

  /** Placa da empresa, na faixa do andar dela (prédio todo). */
  sign(text: string, color: string, count: number, waiting: number, cx: number, cy: number): void {
    const { ctx } = this;
    const t = this.fit(SIGN, text, 170);
    const tw = this.width(SIGN, t);
    const extra = waiting ? `✋ ${waiting}` : String(count);
    const ew = this.width(NAME, extra) + 12;
    const w = Math.round(tw + ew + 30);
    const h = 28;
    const x = Math.round(cx - w / 2);
    const y = Math.round(cy - h / 2);
    this.taken.push(x, y, w, h);
    this.pill(x, y + 2, w, h, 8, 'rgba(16,20,32,0.3)');
    this.pill(x, y, w, h, 8, '#13173a');
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, 6, h, [8, 0, 0, 8]);
    ctx.fill();
    ctx.font = SIGN;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(t, x + 14, y + h / 2 + 1);
    this.pill(x + tw + 22, y + 6, ew, h - 12, 6, waiting ? '#ffcf4a' : 'rgba(255,255,255,0.16)');
    ctx.font = NAME;
    ctx.fillStyle = waiting ? '#3b2a00' : '#e6ebf7';
    ctx.fillText(extra, x + tw + 28, y + h / 2 + 0.5);
  }
}

function light(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.62;
}
