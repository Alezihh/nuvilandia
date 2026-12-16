// appearanceFromSeed saiu de client/src/art/character/appearance.ts para shared/world/appearance-flat.ts: estas são as
// saídas do módulo antigo (gravadas antes da mudança) para 20 sementes, sem look, com look 'f', com look 'm' de
// subagente e com peças do editor por cima. Qualquer diferença muda a aparência de todos os personagens.
import { describe, expect, it } from 'vitest';
import { PART_KEYS, parseAppearanceParts } from '../appearance';
import { hash32 } from '../hash';
import { appearanceFromSeed, flattenAppearance, type SeedAppearance } from './appearance-flat';

const SIG_KEYS = [
  'skin', 'hair', 'hairStyle', 'eyes', 'top', 'topAccent', 'topStyle', 'bottom', 'bottomStyle', 'shoes', 'accessory',
  'accessoryColor', 'facialHair', 'lanyard', 'look',
] as const;
const sig = (a: SeedAppearance) => SIG_KEYS.map((k) => String(a[k] ?? '-')).join('|');

/** [semente, sem opções, look 'f', look 'm' + sub, look 'f' + peças] — regravado com a paleta do Nuvilandia. */
const GOLDEN: Array<[number, string, string, string, string]> = [
  [0, "#eab894|#3f2c22|buzz|#5a3b22|#7a5a8a|#e8e3d6|jacket|#5f6845|pants|#6b4630|none|#2b2b33|mustache|-|m", "#eab894|#3f2c22|curly|#5a3b22|#ffe9a8|#7ad3e6|blouse|#2c2c35|skirt|#3f63a8|glasses|#2b2b33|none|-|f", "#eab894|#3f2c22|buzz|#5a3b22|#7a5a8a|#e8e3d6|jacket|#5f6845|pants|#6b4630|none|#2b2b33|mustache|#7fd4ff|m", "#eab894|#3f2c22|bob|#5a3b22|#4a86d8|#7ad3e6|blouse|#2c2c35|skirt|#3f63a8|cap|#2b2b33|none|-|f"],
  [1, "#5a3623|#3f2c22|wavy|#2b2236|#e3e1f6|#e2566b|shirt_tie|#3f5f8c|pants|#2b2b33|cap|#4bab72|none|-|m", "#5a3623|#3f2c22|wavy|#2b2236|#ff8f87|#5fcfa8|sweater|#3f5f8c|skirt|#2b2b33|earrings|#f2c14e|none|-|f", "#5a3623|#3f2c22|wavy|#2b2236|#e3e1f6|#e2566b|shirt_tie|#3f5f8c|pants|#2b2b33|cap|#4bab72|none|#5fcfa8|m", "#5a3623|#3f2c22|bob|#2b2236|#4a86d8|#5fcfa8|sweater|#3f5f8c|skirt|#2b2b33|cap|#f2c14e|none|-|f"],
  [2, "#eab894|#2b2530|bun|#4a2f22|#3b4a7a|#2f6fb8|polo|#2e3e5e|pants|#b88752|headphones|#efb54a|none|-|m", "#eab894|#2b2530|pigtails|#4a2f22|#3b4a7a|#e9dcc6|blouse|#b49c72|pants|#2b2b33|earrings|#d9dde3|none|-|f", "#eab894|#2b2530|bun|#4a2f22|#3b4a7a|#2f6fb8|polo|#2e3e5e|pants|#b88752|headphones|#efb54a|none|#5fcfa8|m", "#eab894|#2b2530|bob|#4a2f22|#4a86d8|#e9dcc6|blouse|#b49c72|pants|#2b2b33|cap|#d9dde3|none|-|f"],
  [7, "#bd8560|#3f2c22|long|#2f5f9e|#dcf2e8|#3b4a7a|shirt_tie|#3f5f8c|skirt|#ececec|headphones|#e2604f|none|-|f", "#bd8560|#3f2c22|long|#2f5f9e|#dcf2e8|#3b4a7a|shirt_tie|#3f5f8c|skirt|#ececec|headphones|#e2604f|none|-|f", "#bd8560|#3f2c22|curly|#2f5f9e|#8fd07a|#6fb6f2|hoodie|#b49c72|pants|#ececec|none|#2b2b33|stubble|#5fcfa8|m", "#bd8560|#3f2c22|bob|#2f5f9e|#4a86d8|#3b4a7a|shirt_tie|#3f5f8c|skirt|#ececec|cap|#e2604f|none|-|f"],
  [42, "#bd8560|#87593a|bun|#4a2f22|#4fa3a5|#f4f6fb|sweater|#b49c72|skirt|#d04848|bow|#e2604f|none|-|f", "#bd8560|#87593a|bun|#4a2f22|#4fa3a5|#f4f6fb|sweater|#b49c72|skirt|#d04848|bow|#e2604f|none|-|f", "#bd8560|#87593a|bun|#4a2f22|#dcf2e8|#7d4cc9|shirt_tie|#b49c72|pants|#d04848|earrings|#f2c14e|none|#a58cf0|m", "#bd8560|#87593a|bob|#4a2f22|#4a86d8|#f4f6fb|sweater|#b49c72|skirt|#d04848|cap|#e2604f|none|-|f"],
  [255, "#9a6444|#5f3c28|bob|#2b2236|#7ad3e6|#f4f6fb|sweater|#2c2c35|pants|#ececec|none|#2b2b33|none|-|f", "#9a6444|#5f3c28|bob|#2b2236|#7ad3e6|#f4f6fb|sweater|#2c2c35|pants|#ececec|none|#2b2b33|none|-|f", "#9a6444|#5f3c28|side_part|#2b2236|#f6dbe7|#2f9e7c|shirt_tie|#2c2c35|pants|#ececec|none|#2b2b33|goatee|#ffd66e|m", "#9a6444|#5f3c28|bob|#2b2236|#4a86d8|#f4f6fb|sweater|#2c2c35|pants|#ececec|cap|#2b2b33|none|-|f"],
  [1000, "#ffe2cc|#2b2530|long|#2f5f9e|#f28fb8|#8fd07a|blouse|#6e4c38|pants|#ececec|sunglasses|#22232b|none|-|f", "#ffe2cc|#2b2530|long|#2f5f9e|#f28fb8|#8fd07a|blouse|#6e4c38|pants|#ececec|sunglasses|#22232b|none|-|f", "#ffe2cc|#2b2530|curly|#2f5f9e|#5a4a7a|#f6e7c8|jacket|#6d7480|pants|#ececec|glasses|#8a8f99|none|#ffd66e|m", "#ffe2cc|#2b2530|bob|#2f5f9e|#4a86d8|#8fd07a|blouse|#6e4c38|pants|#ececec|cap|#22232b|none|-|f"],
  [4242, "#5a3623|#5f3c28|ponytail|#4a2f22|#8fd07a|#3b4a7a|blouse|#2e3e5e|skirt|#3f63a8|headphones|#36b0b0|none|-|f", "#5a3623|#5f3c28|ponytail|#4a2f22|#8fd07a|#3b4a7a|blouse|#2e3e5e|skirt|#3f63a8|headphones|#36b0b0|none|-|f", "#5a3623|#5f3c28|afro|#4a2f22|#8fd07a|#3b4a7a|blouse|#2e3e5e|pants|#3f63a8|glasses|#8a8f99|stubble|#ffb27a|m", "#5a3623|#5f3c28|bob|#4a2f22|#4a86d8|#3b4a7a|blouse|#2e3e5e|skirt|#3f63a8|cap|#36b0b0|none|-|f"],
  [65535, "#d69f78|#2b2530|pigtails|#2f5f9e|#2a2f45|#f4f4f0|jacket|#9b3b3b|pants|#ececec|none|#2b2b33|none|-|f", "#d69f78|#2b2530|pigtails|#2f5f9e|#2a2f45|#f4f4f0|jacket|#9b3b3b|pants|#ececec|none|#2b2b33|none|-|f", "#d69f78|#2b2530|mohawk|#2f5f9e|#c7b8f5|#a58cf0|sweater|#3f5f8c|pants|#7d8592|sunglasses|#22232b|none|#f28fb8|m", "#d69f78|#2b2530|bob|#2f5f9e|#4a86d8|#f4f4f0|jacket|#9b3b3b|pants|#ececec|cap|#2b2b33|none|-|f"],
  [99991, "#f6cfb0|#3f2c22|long|#3c7a52|#b45f9c|#ffe9a8|sweater|#6d7480|shorts|#2b2b33|none|#2b2b33|none|-|f", "#f6cfb0|#3f2c22|long|#3c7a52|#b45f9c|#ffe9a8|sweater|#6d7480|shorts|#2b2b33|none|#2b2b33|none|-|f", "#f6cfb0|#3f2c22|curly|#3c7a52|#b45f9c|#ffe9a8|sweater|#6d7480|pants|#2b2b33|none|#2b2b33|none|#ffd66e|m", "#f6cfb0|#3f2c22|bob|#3c7a52|#4a86d8|#ffe9a8|sweater|#6d7480|shorts|#2b2b33|cap|#2b2b33|none|-|f"],
  [123456, "#5a3623|#2b2530|afro|#4a2f22|#b45f9c|#4fa3a5|blouse|#2c3655|skirt|#2b2b33|none|#2b2b33|none|-|f", "#5a3623|#2b2530|afro|#4a2f22|#b45f9c|#4fa3a5|blouse|#2c3655|skirt|#2b2b33|none|#2b2b33|none|-|f", "#5a3623|#2b2530|spiky|#4a2f22|#b45f9c|#4fa3a5|polo|#3f5f8c|pants|#2b2b33|none|#2b2b33|goatee|#7fd4ff|m", "#5a3623|#2b2530|bob|#4a2f22|#4a86d8|#4fa3a5|blouse|#2c3655|skirt|#2b2b33|cap|#2b2b33|none|-|f"],
  [777777, "#ffe2cc|#5f3c28|buzz|#2b2236|#56607a|#7ad3e6|sweater|#2e3e5e|pants|#6b4630|none|#2b2b33|none|-|m", "#ffe2cc|#5f3c28|curly|#2b2236|#7a5a8a|#e8e3d6|jacket|#2c2c35|pants|#6b4630|glasses|#8a8f99|none|-|f", "#ffe2cc|#5f3c28|buzz|#2b2236|#56607a|#7ad3e6|sweater|#2e3e5e|pants|#6b4630|none|#2b2b33|none|#ffd66e|m", "#ffe2cc|#5f3c28|bob|#2b2236|#4a86d8|#e8e3d6|jacket|#2c2c35|pants|#6b4630|cap|#8a8f99|none|-|f"],
  [1000000, "#d69f78|#8e3b2b|curly|#2f5f9e|#7ad3e6|#6fb6f2|sweater|#2e3e5e|pants|#ececec|none|#2b2b33|none|-|f", "#d69f78|#8e3b2b|curly|#2f5f9e|#7ad3e6|#6fb6f2|sweater|#2e3e5e|pants|#ececec|none|#2b2b33|none|-|f", "#d69f78|#8e3b2b|buzz|#2f5f9e|#f6dbe7|#e2566b|shirt_tie|#2e3e5e|pants|#ececec|none|#2b2b33|none|#f28fb8|m", "#d69f78|#8e3b2b|bob|#2f5f9e|#4a86d8|#6fb6f2|sweater|#2e3e5e|pants|#ececec|cap|#2b2b33|none|-|f"],
  [16777216, "#eab894|#3f2c22|curly|#2b2236|#2f5f6b|#ffe9a8|jacket|#3f5f8c|shorts|#6b4630|headphones|#4a86d8|beard|-|m", "#eab894|#3f2c22|long|#2b2236|#f4f6fb|#ffe9a8|blouse|#e2ded5|skirt|#2b2b33|glasses|#b03a3a|none|-|f", "#eab894|#3f2c22|curly|#2b2236|#2f5f6b|#ffe9a8|jacket|#3f5f8c|shorts|#6b4630|headphones|#4a86d8|beard|#f28fb8|m", "#eab894|#3f2c22|bob|#2b2236|#4a86d8|#ffe9a8|blouse|#e2ded5|skirt|#2b2b33|cap|#b03a3a|none|-|f"],
  [2654435769, "#ffe2cc|#2b2530|long|#5a3b22|#9a86c8|#dfe7ef|jacket|#2e3e5e|skirt|#2b2b33|earrings|#f2c14e|none|-|f", "#ffe2cc|#2b2530|long|#5a3b22|#9a86c8|#dfe7ef|jacket|#2e3e5e|skirt|#2b2b33|earrings|#f2c14e|none|-|f", "#ffe2cc|#2b2530|side_part|#5a3b22|#ff8f87|#7ad3e6|sweater|#b49c72|pants|#2b2b33|none|#2b2b33|stubble|#a58cf0|m", "#ffe2cc|#2b2530|bob|#5a3b22|#4a86d8|#dfe7ef|jacket|#2e3e5e|skirt|#2b2b33|cap|#f2c14e|none|-|f"],
  [3735928559, "#bd8560|#d6ae68|bald|#4a2f22|#ffe9a8|#b45f9c|polo|#2c3655|pants|#2b2b33|none|#2b2b33|stubble|-|m", "#bd8560|#d6ae68|wavy|#4a2f22|#ffe9a8|#e9dcc6|blouse|#2c3655|shorts|#b88752|none|#2b2b33|none|-|f", "#bd8560|#d6ae68|bald|#4a2f22|#ffe9a8|#b45f9c|polo|#2c3655|pants|#2b2b33|none|#2b2b33|stubble|#a58cf0|m", "#bd8560|#d6ae68|bob|#4a2f22|#4a86d8|#e9dcc6|blouse|#2c3655|shorts|#b88752|cap|#2b2b33|none|-|f"],
  [2147483648, "#d69f78|#2b2530|long|#5a3b22|#e9dcc6|#2f6fb8|sweater|#3f5f8c|pants|#6b4630|bow|#efb54a|none|-|f", "#d69f78|#2b2530|long|#5a3b22|#e9dcc6|#2f6fb8|sweater|#3f5f8c|pants|#6b4630|bow|#efb54a|none|-|f", "#d69f78|#2b2530|side_part|#5a3b22|#dcf2e8|#f0a93a|shirt_tie|#3f5f8c|pants|#6b4630|beanie|#4bab72|none|#ffd66e|m", "#d69f78|#2b2530|bob|#5a3b22|#4a86d8|#2f6fb8|sweater|#3f5f8c|pants|#6b4630|cap|#efb54a|none|-|f"],
  [3141592653, "#9a6444|#3f2c22|buzz|#2b2236|#f4f6fb|#ff8f87|polo|#2e3e5e|pants|#ececec|none|#2b2b33|none|-|m", "#9a6444|#3f2c22|curly|#2b2236|#f4f6fb|#4fa3a5|blouse|#6d7480|pants|#2b2b33|glasses|#3f63a8|none|-|f", "#9a6444|#3f2c22|buzz|#2b2236|#f4f6fb|#ff8f87|polo|#2e3e5e|pants|#ececec|none|#2b2b33|none|#7fd4ff|m", "#9a6444|#3f2c22|bob|#2b2236|#4a86d8|#4fa3a5|blouse|#6d7480|pants|#2b2b33|cap|#3f63a8|none|-|f"],
  [4294967295, "#7a4a31|#2b2530|side_part|#4a2f22|#f28fb8|#f6e7c8|hoodie|#2c2c35|shorts|#d04848|none|#2b2b33|goatee|-|m", "#7a4a31|#2b2530|long|#4a2f22|#f28fb8|#5fcfa8|sweater|#6e4c38|skirt|#6b4630|cap|#2b2b33|none|-|f", "#7a4a31|#2b2530|side_part|#4a2f22|#f28fb8|#f6e7c8|hoodie|#2c2c35|shorts|#d04848|none|#2b2b33|goatee|#a58cf0|m", "#7a4a31|#2b2530|bob|#4a2f22|#4a86d8|#5fcfa8|sweater|#6e4c38|skirt|#6b4630|cap|#2b2b33|none|-|f"],
  [2718281828, "#bd8560|#3f2c22|short|#2b2236|#2f6fb8|#a58cf0|blouse|#2e3e5e|pants|#2b2b33|none|#2b2b33|none|-|f", "#bd8560|#3f2c22|short|#2b2236|#2f6fb8|#a58cf0|blouse|#2e3e5e|pants|#2b2b33|none|#2b2b33|none|-|f", "#bd8560|#3f2c22|short|#2b2236|#2a2f45|#e8e3d6|jacket|#2e3e5e|pants|#2b2b33|none|#2b2b33|none|#ffd66e|m", "#bd8560|#3f2c22|bob|#2b2236|#4a86d8|#a58cf0|blouse|#2e3e5e|pants|#2b2b33|cap|#2b2b33|none|-|f"],
];

describe('appearanceFromSeed (movida para shared/world)', () => {
  it('as mesmas aparências do módulo antigo em 20 sementes', () => {
    expect(GOLDEN).toHaveLength(20);
    for (const [seed, plain, f, mSub, parts] of GOLDEN) {
      expect(sig(appearanceFromSeed(seed)), `semente ${seed}`).toBe(plain);
      expect(sig(appearanceFromSeed(seed, { look: 'f' })), `semente ${seed} f`).toBe(f);
      expect(sig(appearanceFromSeed(seed, { look: 'm', sub: true })), `semente ${seed} m sub`).toBe(mSub);
      expect(sig(appearanceFromSeed(seed, { look: 'f', parts: { hairStyle: 'bob', top: '#4a86d8', accessory: 'cap' } })), `semente ${seed} peças`).toBe(parts);
    }
  });
});

describe('flattenAppearance', () => {
  it('só as 13 peças de PART_KEYS, nessa ordem, sem lanyard, look nem semente', () => {
    for (const seed of [0, 1, 99, hash32('a_3f9d2c7e'), 4294967295]) {
      const flat = flattenAppearance(seed);
      expect(Object.keys(flat)).toEqual([...PART_KEYS]);
      expect(parseAppearanceParts(flat)).toEqual(flat);
      expect(JSON.stringify(flat)).not.toMatch(/lanyard|look|seed/);
    }
  });

  it('é o sorteio da semente com o look pedido, e as peças do editor vão por cima', () => {
    const seed = hash32('a_71c0b5a9');
    const a = appearanceFromSeed(seed, { look: 'm' });
    const flat = flattenAppearance(seed, undefined, 'm');
    for (const k of PART_KEYS) expect(flat[k]).toBe(a[k]);
    const edited = flattenAppearance(seed, { hair: '#e47aa8', hairStyle: 'afro' }, 'm');
    expect(edited.hair).toBe('#e47aa8');
    expect(edited.hairStyle).toBe('afro');
    expect(edited.skin).toBe(a.skin);
    // Um undefined explícito não apaga a peça sorteada.
    expect(flattenAppearance(seed, { skin: undefined }, 'm').skin).toBe(a.skin);
  });

  it('look feminino nunca leva barba', () => {
    for (let i = 0; i < 200; i++) expect(flattenAppearance(hash32(`a_${i}`), undefined, 'f').facialHair).toBe('none');
  });
});
