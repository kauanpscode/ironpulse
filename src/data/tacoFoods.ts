import type { TacoFoodItem } from '../types';

/**
 * Normalizes Portuguese text for fast, accent-insensitive offline search.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Curated offline Brazilian food catalog based on Tabela TACO (UNICAMP 4ª ed.)
 * + common Brazilian gym/hypertrophy staples and household servings.
 * Stored as a static JS/TS bundle (not SQLite rows) to keep local DB tiny & search <5ms.
 */
export const TACO_FOODS: readonly TacoFoodItem[] = [
  // === PROTEÍNAS ===
  {
    id: 'taco-frango-peito-grelhado',
    name: 'Peito de frango grelhado',
    category: 'Proteínas',
    kcalPer100g: 159,
    proteinPer100g: 32.0,
    carbsPer100g: 0,
    fatPer100g: 2.5,
    servings: [
      { label: '1 filé médio (120g)', grams: 120 },
      { label: '1 filé grande (180g)', grams: 180 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['file de frango', 'frango desfiado', 'peito'],
  },
  {
    id: 'taco-frango-coxa-assada',
    name: 'Sobrecoxa de frango assada (sem pele)',
    category: 'Proteínas',
    kcalPer100g: 185,
    proteinPer100g: 27.5,
    carbsPer100g: 0,
    fatPer100g: 7.8,
    servings: [
      { label: '1 unidade média (100g)', grams: 100 },
      { label: '2 unidades (200g)', grams: 200 },
    ],
    aliases: ['coxa de frango', 'frango assado'],
  },
  {
    id: 'taco-patinho-moido',
    name: 'Patinho bovino moído refogado',
    category: 'Proteínas',
    kcalPer100g: 219,
    proteinPer100g: 35.9,
    carbsPer100g: 0,
    fatPer100g: 7.3,
    servings: [
      { label: '1 porção (120g)', grams: 120 },
      { label: '1 col. servir (45g)', grams: 45 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['carne moida', 'patinho', 'bovina'],
  },
  {
    id: 'taco-acem-cozido',
    name: 'Acém bovino cozido',
    category: 'Proteínas',
    kcalPer100g: 215,
    proteinPer100g: 26.7,
    carbsPer100g: 0,
    fatPer100g: 10.9,
    servings: [
      { label: '1 porção (120g)', grams: 120 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['carne de panela', 'carne cozida'],
  },
  {
    id: 'taco-contrafile-grelhado',
    name: 'Contra-filé grelhado (sem gordura)',
    category: 'Proteínas',
    kcalPer100g: 194,
    proteinPer100g: 32.4,
    carbsPer100g: 0,
    fatPer100g: 6.0,
    servings: [
      { label: '1 bife médio (130g)', grams: 130 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['bife', 'churrasco', 'alcatra'],
  },
  {
    id: 'taco-coxao-mole-grelhado',
    name: 'Coxão mole grelhado',
    category: 'Proteínas',
    kcalPer100g: 219,
    proteinPer100g: 32.4,
    carbsPer100g: 0,
    fatPer100g: 8.9,
    servings: [
      { label: '1 bife médio (120g)', grams: 120 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['bife', 'carne vermelha'],
  },
  {
    id: 'taco-lombo-suino-assado',
    name: 'Lombo suíno assado',
    category: 'Proteínas',
    kcalPer100g: 210,
    proteinPer100g: 35.7,
    carbsPer100g: 0,
    fatPer100g: 6.4,
    servings: [
      { label: '1 fatia grande (120g)', grams: 120 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['porco', 'bisteca', 'suino'],
  },
  {
    id: 'taco-tilapia-grelhada',
    name: 'Filé de tilápia grelhado',
    category: 'Proteínas',
    kcalPer100g: 128,
    proteinPer100g: 26.2,
    carbsPer100g: 0,
    fatPer100g: 2.7,
    servings: [
      { label: '1 filé médio (120g)', grams: 120 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['peixe', 'tilapia', 'saint peter'],
  },
  {
    id: 'taco-salmao-grelhado',
    name: 'Salmão grelhado',
    category: 'Proteínas',
    kcalPer100g: 229,
    proteinPer100g: 23.9,
    carbsPer100g: 0,
    fatPer100g: 14.0,
    servings: [
      { label: '1 posta média (130g)', grams: 130 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['peixe', 'salmao'],
  },
  {
    id: 'taco-atum-agua',
    name: 'Atum sólido em água (escorrido)',
    category: 'Proteínas',
    kcalPer100g: 118,
    proteinPer100g: 26.2,
    carbsPer100g: 0,
    fatPer100g: 1.0,
    servings: [
      { label: '1 lata escorrida (120g)', grams: 120 },
      { label: '1/2 lata (60g)', grams: 60 },
    ],
    aliases: ['atum lata'],
  },
  {
    id: 'taco-sardinha-assada',
    name: 'Sardinha assada',
    category: 'Proteínas',
    kcalPer100g: 164,
    proteinPer100g: 32.2,
    carbsPer100g: 0,
    fatPer100g: 3.0,
    servings: [{ label: '2 unidades (100g)', grams: 100 }],
    aliases: ['peixe'],
  },
  {
    id: 'taco-ovo-cozido',
    name: 'Ovo de galinha inteiro cozido',
    category: 'Proteínas',
    kcalPer100g: 146,
    proteinPer100g: 13.3,
    carbsPer100g: 0.6,
    fatPer100g: 9.5,
    servings: [
      { label: '1 unidade (50g)', grams: 50 },
      { label: '2 unidades (100g)', grams: 100 },
      { label: '3 unidades (150g)', grams: 150 },
      { label: '4 unidades (200g)', grams: 200 },
    ],
    aliases: ['ovo', 'ovos', 'ovo mexido', 'omelete'],
  },
  {
    id: 'taco-ovo-mexido',
    name: 'Ovo mexido (sem óleo)',
    category: 'Proteínas',
    kcalPer100g: 149,
    proteinPer100g: 13.0,
    carbsPer100g: 1.2,
    fatPer100g: 10.0,
    servings: [
      { label: '2 ovos (100g)', grams: 100 },
      { label: '3 ovos (150g)', grams: 150 },
      { label: '4 ovos (200g)', grams: 200 },
    ],
    aliases: ['ovos mexidos', 'omelete'],
  },
  {
    id: 'taco-clara-ovo',
    name: 'Clara de ovo cozida',
    category: 'Proteínas',
    kcalPer100g: 52,
    proteinPer100g: 10.9,
    carbsPer100g: 0.7,
    fatPer100g: 0.2,
    servings: [
      { label: '1 clara (33g)', grams: 33 },
      { label: '3 claras (100g)', grams: 100 },
    ],
    aliases: ['clara', 'ovo'],
  },
  {
    id: 'taco-peito-peru',
    name: 'Peito de peru defumado fatiado',
    category: 'Proteínas',
    kcalPer100g: 104,
    proteinPer100g: 18.5,
    carbsPer100g: 1.5,
    fatPer100g: 2.4,
    servings: [
      { label: '2 fatias (40g)', grams: 40 },
      { label: '4 fatias (80g)', grams: 80 },
    ],
    aliases: ['frios', 'peru'],
  },
  {
    id: 'taco-tofu',
    name: 'Tofu firme',
    category: 'Proteínas',
    kcalPer100g: 64,
    proteinPer100g: 6.6,
    carbsPer100g: 2.1,
    fatPer100g: 4.0,
    servings: [{ label: '2 fatias médias (100g)', grams: 100 }],
    aliases: ['soja', 'vegano'],
  },

  // === CARBOIDRATOS & GRÃOS ===
  {
    id: 'taco-arroz-branco',
    name: 'Arroz branco cozido',
    category: 'Carboidratos',
    kcalPer100g: 128,
    proteinPer100g: 2.5,
    carbsPer100g: 28.1,
    fatPer100g: 0.2,
    servings: [
      { label: '1 col. sopa cheia (25g)', grams: 25 },
      { label: '4 col. sopa (100g)', grams: 100 },
      { label: '1 porção média (150g)', grams: 150 },
      { label: '1 porção grande (200g)', grams: 200 },
    ],
    aliases: ['arroz', 'arroz tipo 1'],
  },
  {
    id: 'taco-arroz-integral',
    name: 'Arroz integral cozido',
    category: 'Carboidratos',
    kcalPer100g: 124,
    proteinPer100g: 2.6,
    carbsPer100g: 25.8,
    fatPer100g: 1.0,
    servings: [
      { label: '4 col. sopa (100g)', grams: 100 },
      { label: '1 porção média (150g)', grams: 150 },
    ],
    aliases: ['arroz'],
  },
  {
    id: 'taco-feijao-carioca',
    name: 'Feijão carioca cozido (com caldo)',
    category: 'Carboidratos',
    kcalPer100g: 76,
    proteinPer100g: 4.8,
    carbsPer100g: 13.6,
    fatPer100g: 0.5,
    servings: [
      { label: '1 concha média (80g)', grams: 80 },
      { label: '1 concha cheia (120g)', grams: 120 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['feijao'],
  },
  {
    id: 'taco-feijao-preto',
    name: 'Feijão preto cozido (com caldo)',
    category: 'Carboidratos',
    kcalPer100g: 77,
    proteinPer100g: 4.5,
    carbsPer100g: 14.0,
    fatPer100g: 0.5,
    servings: [
      { label: '1 concha média (80g)', grams: 80 },
      { label: '1 concha cheia (120g)', grams: 120 },
    ],
    aliases: ['feijao'],
  },
  {
    id: 'taco-lentilha-cozida',
    name: 'Lentilha cozida',
    category: 'Carboidratos',
    kcalPer100g: 93,
    proteinPer100g: 6.3,
    carbsPer100g: 16.3,
    fatPer100g: 0.5,
    servings: [{ label: '1 concha (100g)', grams: 100 }],
    aliases: ['leguminosa'],
  },
  {
    id: 'taco-grao-de-bico',
    name: 'Grão-de-bico cozido',
    category: 'Carboidratos',
    kcalPer100g: 164,
    proteinPer100g: 8.9,
    carbsPer100g: 27.4,
    fatPer100g: 2.6,
    servings: [{ label: '1 concha (100g)', grams: 100 }],
    aliases: ['grao de bico'],
  },
  {
    id: 'taco-batata-doce',
    name: 'Batata-doce cozida',
    category: 'Carboidratos',
    kcalPer100g: 77,
    proteinPer100g: 0.6,
    carbsPer100g: 18.4,
    fatPer100g: 0.1,
    servings: [
      { label: '1 porção média (150g)', grams: 150 },
      { label: '1 porção grande (200g)', grams: 200 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['batata doce'],
  },
  {
    id: 'taco-batata-inglesa',
    name: 'Batata inglesa cozida / airfryer',
    category: 'Carboidratos',
    kcalPer100g: 52,
    proteinPer100g: 1.2,
    carbsPer100g: 11.9,
    fatPer100g: 0.1,
    servings: [
      { label: '1 unidade média (150g)', grams: 150 },
      { label: '200g', grams: 200 },
    ],
    aliases: ['batata', 'pure de batata'],
  },
  {
    id: 'taco-mandioca-cozida',
    name: 'Mandioca (aipim/macaxeira) cozida',
    category: 'Carboidratos',
    kcalPer100g: 125,
    proteinPer100g: 0.6,
    carbsPer100g: 30.1,
    fatPer100g: 0.3,
    servings: [
      { label: '1 pedaço médio (100g)', grams: 100 },
      { label: '150g', grams: 150 },
    ],
    aliases: ['aipim', 'macaxeira'],
  },
  {
    id: 'taco-macarrao-cozido',
    name: 'Macarrão cozido (sem molho)',
    category: 'Carboidratos',
    kcalPer100g: 157,
    proteinPer100g: 5.8,
    carbsPer100g: 30.9,
    fatPer100g: 0.9,
    servings: [
      { label: '1 pegador médio (110g)', grams: 110 },
      { label: '1 prato (200g)', grams: 200 },
    ],
    aliases: ['massa', 'espaguete', 'penne'],
  },
  {
    id: 'taco-pao-frances',
    name: 'Pão francês',
    category: 'Carboidratos',
    kcalPer100g: 300,
    proteinPer100g: 8.0,
    carbsPer100g: 58.6,
    fatPer100g: 3.1,
    servings: [
      { label: '1 unidade (50g)', grams: 50 },
      { label: '2 unidades (100g)', grams: 100 },
    ],
    aliases: ['pao', 'cacetinho', 'pao de sal'],
  },
  {
    id: 'taco-pao-forma-integral',
    name: 'Pão de forma integral',
    category: 'Carboidratos',
    kcalPer100g: 253,
    proteinPer100g: 9.4,
    carbsPer100g: 49.9,
    fatPer100g: 3.7,
    servings: [
      { label: '1 fatia (25g)', grams: 25 },
      { label: '2 fatias (50g)', grams: 50 },
    ],
    aliases: ['pao integral', 'pao de forma'],
  },
  {
    id: 'taco-pao-forma-tradicional',
    name: 'Pão de forma tradicional',
    category: 'Carboidratos',
    kcalPer100g: 269,
    proteinPer100g: 8.3,
    carbsPer100g: 50.1,
    fatPer100g: 3.8,
    servings: [
      { label: '2 fatias (50g)', grams: 50 },
      { label: '1 fatia (25g)', grams: 25 },
    ],
    aliases: ['pao branco'],
  },
  {
    id: 'taco-tapioca-goma',
    name: 'Goma de tapioca hidratada',
    category: 'Carboidratos',
    kcalPer100g: 240,
    proteinPer100g: 0.2,
    carbsPer100g: 59.5,
    fatPer100g: 0.0,
    servings: [
      { label: '3 col. sopa (60g)', grams: 60 },
      { label: '5 col. sopa (100g)', grams: 100 },
    ],
    aliases: ['tapioca', 'beiju'],
  },
  {
    id: 'taco-cuscuz-milho',
    name: 'Cuscuz de milho cozido',
    category: 'Carboidratos',
    kcalPer100g: 113,
    proteinPer100g: 2.2,
    carbsPer100g: 25.3,
    fatPer100g: 0.7,
    servings: [
      { label: '1 porção média (135g)', grams: 135 },
      { label: '100g', grams: 100 },
    ],
    aliases: ['flocao', 'cuscuz nordestino'],
  },
  {
    id: 'taco-aveia-flocos',
    name: 'Aveia em flocos',
    category: 'Carboidratos',
    kcalPer100g: 394,
    proteinPer100g: 13.9,
    carbsPer100g: 66.6,
    fatPer100g: 8.5,
    servings: [
      { label: '2 col. sopa (30g)', grams: 30 },
      { label: '4 col. sopa (60g)', grams: 60 },
    ],
    aliases: ['aveia', 'mingau'],
  },
  {
    id: 'taco-granola',
    name: 'Granola tradicional',
    category: 'Carboidratos',
    kcalPer100g: 421,
    proteinPer100g: 9.8,
    carbsPer100g: 71.0,
    fatPer100g: 12.2,
    servings: [
      { label: '2 col. sopa (30g)', grams: 30 },
      { label: '1/2 xícara (50g)', grams: 50 },
    ],
    aliases: ['cereal'],
  },
  {
    id: 'taco-farofa-pronta',
    name: 'Farofa de mandioca temperada',
    category: 'Carboidratos',
    kcalPer100g: 406,
    proteinPer100g: 2.1,
    carbsPer100g: 80.3,
    fatPer100g: 9.1,
    servings: [
      { label: '1 col. sopa (15g)', grams: 15 },
      { label: '2 col. sopa (30g)', grams: 30 },
    ],
    aliases: ['farinha'],
  },
  {
    id: 'taco-mel',
    name: 'Mel de abelha',
    category: 'Carboidratos',
    kcalPer100g: 309,
    proteinPer100g: 0.0,
    carbsPer100g: 84.0,
    fatPer100g: 0.0,
    servings: [{ label: '1 col. sopa (20g)', grams: 20 }],
    aliases: ['pre treino'],
  },
  {
    id: 'taco-doce-de-leite',
    name: 'Doce de leite cremoso',
    category: 'Carboidratos',
    kcalPer100g: 306,
    proteinPer100g: 5.5,
    carbsPer100g: 59.5,
    fatPer100g: 6.0,
    servings: [
      { label: '1 col. sopa (20g)', grams: 20 },
      { label: '2 col. sopa (40g)', grams: 40 },
    ],
    aliases: ['pre treino', 'sobremesa'],
  },

  // === FRUTAS & VEGETAIS ===
  {
    id: 'taco-banana-prata',
    name: 'Banana prata',
    category: 'Frutas',
    kcalPer100g: 98,
    proteinPer100g: 1.3,
    carbsPer100g: 26.0,
    fatPer100g: 0.1,
    servings: [
      { label: '1 unidade média (70g)', grams: 70 },
      { label: '2 unidades (140g)', grams: 140 },
    ],
    aliases: ['banana'],
  },
  {
    id: 'taco-banana-nanica',
    name: 'Banana nanica / caturra',
    category: 'Frutas',
    kcalPer100g: 92,
    proteinPer100g: 1.4,
    carbsPer100g: 23.8,
    fatPer100g: 0.1,
    servings: [
      { label: '1 unidade média (90g)', grams: 90 },
      { label: '2 unidades (180g)', grams: 180 },
    ],
    aliases: ['banana'],
  },
  {
    id: 'taco-maca',
    name: 'Maçã Fuji (com casca)',
    category: 'Frutas',
    kcalPer100g: 56,
    proteinPer100g: 0.3,
    carbsPer100g: 15.2,
    fatPer100g: 0.0,
    servings: [{ label: '1 unidade média (130g)', grams: 130 }],
    aliases: ['maca'],
  },
  {
    id: 'taco-mamao-papaya',
    name: 'Mamão papaia',
    category: 'Frutas',
    kcalPer100g: 40,
    proteinPer100g: 0.5,
    carbsPer100g: 10.4,
    fatPer100g: 0.1,
    servings: [{ label: '1/2 unidade (150g)', grams: 150 }],
    aliases: ['mamao'],
  },
  {
    id: 'taco-morango',
    name: 'Morango fresco',
    category: 'Frutas',
    kcalPer100g: 30,
    proteinPer100g: 0.9,
    carbsPer100g: 6.8,
    fatPer100g: 0.3,
    servings: [{ label: '10 unidades (120g)', grams: 120 }],
    aliases: ['fruta vermelha'],
  },
  {
    id: 'taco-uva',
    name: 'Uva sem semente',
    category: 'Frutas',
    kcalPer100g: 53,
    proteinPer100g: 0.7,
    carbsPer100g: 13.6,
    fatPer100g: 0.2,
    servings: [{ label: '1 cacho pequeno (100g)', grams: 100 }],
    aliases: ['fruta'],
  },
  {
    id: 'taco-manga',
    name: 'Manga palmer',
    category: 'Frutas',
    kcalPer100g: 72,
    proteinPer100g: 0.4,
    carbsPer100g: 19.4,
    fatPer100g: 0.2,
    servings: [{ label: '1 xícara picada (150g)', grams: 150 }],
    aliases: ['fruta'],
  },
  {
    id: 'taco-laranja',
    name: 'Laranja pera',
    category: 'Frutas',
    kcalPer100g: 37,
    proteinPer100g: 1.0,
    carbsPer100g: 8.9,
    fatPer100g: 0.1,
    servings: [{ label: '1 unidade média (140g)', grams: 140 }],
    aliases: ['fruta'],
  },
  {
    id: 'taco-abacaxi',
    name: 'Abacaxi pérola',
    category: 'Frutas',
    kcalPer100g: 48,
    proteinPer100g: 0.9,
    carbsPer100g: 12.3,
    fatPer100g: 0.1,
    servings: [{ label: '2 fatias (150g)', grams: 150 }],
    aliases: ['fruta'],
  },
  {
    id: 'taco-abacate',
    name: 'Abacate',
    category: 'Gorduras',
    kcalPer100g: 96,
    proteinPer100g: 1.2,
    carbsPer100g: 6.0,
    fatPer100g: 8.4,
    servings: [
      { label: '2 col. sopa (60g)', grams: 60 },
      { label: '1/4 unidade (100g)', grams: 100 },
    ],
    aliases: ['avocado', 'guacamole'],
  },
  {
    id: 'taco-salada-verde',
    name: 'Salada verde (alface, tomate, pepino)',
    category: 'Frutas',
    kcalPer100g: 16,
    proteinPer100g: 1.1,
    carbsPer100g: 3.1,
    fatPer100g: 0.2,
    servings: [{ label: '1 prato sobremesa (100g)', grams: 100 }],
    aliases: ['legumes', 'alface', 'tomate', 'brocolis'],
  },
  {
    id: 'taco-brocolis-cozido',
    name: 'Brócolis cozido',
    category: 'Frutas',
    kcalPer100g: 25,
    proteinPer100g: 2.1,
    carbsPer100g: 4.4,
    fatPer100g: 0.5,
    servings: [{ label: '1 xícara (100g)', grams: 100 }],
    aliases: ['vegetal', 'legumes'],
  },

  // === LATICÍNIOS ===
  {
    id: 'taco-leite-desnatado',
    name: 'Leite desnatado',
    category: 'Laticínios',
    kcalPer100g: 35,
    proteinPer100g: 3.3,
    carbsPer100g: 4.9,
    fatPer100g: 0.2,
    servings: [
      { label: '1 copo (200ml)', grams: 200 },
      { label: '1 copo grande (300ml)', grams: 300 },
    ],
    aliases: ['leite'],
  },
  {
    id: 'taco-leite-integral',
    name: 'Leite integral',
    category: 'Laticínios',
    kcalPer100g: 61,
    proteinPer100g: 3.2,
    carbsPer100g: 4.7,
    fatPer100g: 3.3,
    servings: [
      { label: '1 copo (200ml)', grams: 200 },
      { label: '1 copo grande (300ml)', grams: 300 },
    ],
    aliases: ['leite'],
  },
  {
    id: 'taco-iogurte-natural-desnatado',
    name: 'Iogurte natural desnatado',
    category: 'Laticínios',
    kcalPer100g: 41,
    proteinPer100g: 3.8,
    carbsPer100g: 5.8,
    fatPer100g: 0.3,
    servings: [{ label: '1 pote (170g)', grams: 170 }],
    aliases: ['iogurte'],
  },
  {
    id: 'taco-iogurte-proteico',
    name: 'Iogurte proteico (tipo YoPRO / Whey)',
    category: 'Laticínios',
    kcalPer100g: 56,
    proteinPer100g: 6.0,
    carbsPer100g: 7.2,
    fatPer100g: 0.4,
    servings: [
      { label: '1 garrafa (250ml = 15g P)', grams: 250 },
      { label: '1 pote (160g)', grams: 160 },
    ],
    aliases: ['yopro', 'bebida lactea proteica', 'whey pronto'],
  },
  {
    id: 'taco-queijo-minas-frescal',
    name: 'Queijo minas frescal',
    category: 'Laticínios',
    kcalPer100g: 264,
    proteinPer100g: 17.4,
    carbsPer100g: 3.2,
    fatPer100g: 20.2,
    servings: [
      { label: '1 fatia média (30g)', grams: 30 },
      { label: '2 fatias (60g)', grams: 60 },
    ],
    aliases: ['queijo branco', 'minas'],
  },
  {
    id: 'taco-queijo-mussarela',
    name: 'Queijo muçarela',
    category: 'Laticínios',
    kcalPer100g: 330,
    proteinPer100g: 22.6,
    carbsPer100g: 3.0,
    fatPer100g: 25.2,
    servings: [
      { label: '1 fatia (20g)', grams: 20 },
      { label: '2 fatias (40g)', grams: 40 },
    ],
    aliases: ['mussarela', 'queijo'],
  },
  {
    id: 'taco-queijo-cottage',
    name: 'Queijo cottage',
    category: 'Laticínios',
    kcalPer100g: 98,
    proteinPer100g: 11.1,
    carbsPer100g: 3.4,
    fatPer100g: 4.3,
    servings: [{ label: '2 col. sopa (50g)', grams: 50 }],
    aliases: ['queijo', 'ricota'],
  },
  {
    id: 'taco-requeijao-light',
    name: 'Requeijão cremoso light',
    category: 'Laticínios',
    kcalPer100g: 176,
    proteinPer100g: 9.0,
    carbsPer100g: 4.2,
    fatPer100g: 13.5,
    servings: [{ label: '1 col. sopa (30g)', grams: 30 }],
    aliases: ['requeijao'],
  },

  // === GORDURAS & OLEAGINOSAS ===
  {
    id: 'taco-azeite-oliva',
    name: 'Azeite de oliva extravirgem',
    category: 'Gorduras',
    kcalPer100g: 884,
    proteinPer100g: 0,
    carbsPer100g: 0,
    fatPer100g: 100,
    servings: [
      { label: '1 col. chá (5g)', grams: 5 },
      { label: '1 col. sopa (10g)', grams: 10 },
    ],
    aliases: ['azeite', 'oleo'],
  },
  {
    id: 'taco-pasta-amendoim',
    name: 'Pasta de amendoim integral (sem açúcar)',
    category: 'Gorduras',
    kcalPer100g: 588,
    proteinPer100g: 25.0,
    carbsPer100g: 20.0,
    fatPer100g: 50.0,
    servings: [
      { label: '1 col. sopa (15g)', grams: 15 },
      { label: '2 col. sopa (30g)', grams: 30 },
    ],
    aliases: ['amendoim', 'peanut butter'],
  },
  {
    id: 'taco-castanha-para',
    name: 'Castanha-do-Pará',
    category: 'Gorduras',
    kcalPer100g: 643,
    proteinPer100g: 14.5,
    carbsPer100g: 15.1,
    fatPer100g: 63.5,
    servings: [{ label: '3 unidades (15g)', grams: 15 }],
    aliases: ['castanha', 'oleaginosa'],
  },
  {
    id: 'taco-manteiga',
    name: 'Manteiga com sal',
    category: 'Gorduras',
    kcalPer100g: 726,
    proteinPer100g: 0.4,
    carbsPer100g: 0.0,
    fatPer100g: 82.4,
    servings: [{ label: '1 ponta de faca / col. chá (10g)', grams: 10 }],
    aliases: ['manteiga'],
  },

  // === SUPLEMENTOS BR ===
  {
    id: 'taco-whey-concentrado',
    name: 'Whey Protein Concentrado (80%)',
    category: 'Suplementos',
    kcalPer100g: 400,
    proteinPer100g: 78.0,
    carbsPer100g: 10.0,
    fatPer100g: 5.5,
    servings: [
      { label: '1 scoop (30g = 23g P)', grams: 30 },
      { label: '1,5 scoop (45g)', grams: 45 },
      { label: '2 scoops (60g)', grams: 60 },
    ],
    aliases: ['whey', 'proteina', 'growth', 'max', 'integralmedica'],
  },
  {
    id: 'taco-whey-isolado',
    name: 'Whey Protein Isolado (90%)',
    category: 'Suplementos',
    kcalPer100g: 375,
    proteinPer100g: 88.0,
    carbsPer100g: 3.0,
    fatPer100g: 1.5,
    servings: [
      { label: '1 scoop (30g = 26g P)', grams: 30 },
      { label: '2 scoops (60g)', grams: 60 },
    ],
    aliases: ['whey', 'iso', 'proteina'],
  },
  {
    id: 'taco-albumina',
    name: 'Albumina em pó',
    category: 'Suplementos',
    kcalPer100g: 365,
    proteinPer100g: 80.0,
    carbsPer100g: 6.0,
    fatPer100g: 0.5,
    servings: [{ label: '1 dose (30g)', grams: 30 }],
    aliases: ['proteina ovo'],
  },
  {
    id: 'taco-hipercalorico',
    name: 'Hipercalórico (Mass Gainer)',
    category: 'Suplementos',
    kcalPer100g: 380,
    proteinPer100g: 15.0,
    carbsPer100g: 76.0,
    fatPer100g: 1.5,
    servings: [
      { label: '1/2 dose (75g)', grams: 75 },
      { label: '1 dose (150g)', grams: 150 },
    ],
    aliases: ['massa', 'bulking'],
  },
  {
    id: 'taco-barra-proteina',
    name: 'Barra de proteína média (45g)',
    category: 'Suplementos',
    kcalPer100g: 365,
    proteinPer100g: 31.0,
    carbsPer100g: 36.0,
    fatPer100g: 11.5,
    servings: [
      { label: '1 barra (45g)', grams: 45 },
      { label: '1 barra grande (60g)', grams: 60 },
    ],
    aliases: ['bold', 'barrinha', 'whey bar'],
  },
  {
    id: 'taco-maltodextrina',
    name: 'Maltodextrina / Dextrose',
    category: 'Suplementos',
    kcalPer100g: 380,
    proteinPer100g: 0,
    carbsPer100g: 95.0,
    fatPer100g: 0,
    servings: [{ label: '1 scoop (30g)', grams: 30 }],
    aliases: ['carbo', 'intra treino'],
  },

  // === PRATOS BR PRÁTICOS ===
  {
    id: 'taco-pf-frango',
    name: 'Prato feito: Arroz, feijão, frango grelhado e salada',
    category: 'Pratos BR',
    kcalPer100g: 132,
    proteinPer100g: 12.2,
    carbsPer100g: 15.8,
    fatPer100g: 2.2,
    servings: [
      { label: 'Marmita P (350g)', grams: 350 },
      { label: 'Marmita M (450g)', grams: 450 },
      { label: 'Marmita G (600g)', grams: 600 },
    ],
    aliases: ['pf', 'marmita', 'almoco'],
  },
  {
    id: 'taco-crepioca-frango',
    name: 'Crepioca (2 ovos + 2 col. tapioca)',
    category: 'Pratos BR',
    kcalPer100g: 185,
    proteinPer100g: 9.2,
    carbsPer100g: 18.0,
    fatPer100g: 7.5,
    servings: [{ label: '1 unidade média (140g)', grams: 140 }],
    aliases: ['crepioca', 'cafe'],
  },
  {
    id: 'taco-strogonoff-frango',
    name: 'Strogonoff de frango (caseiro)',
    category: 'Pratos BR',
    kcalPer100g: 168,
    proteinPer100g: 18.5,
    carbsPer100g: 4.5,
    fatPer100g: 8.5,
    servings: [{ label: '1 concha grande (150g)', grams: 150 }],
    aliases: ['estrogonofe'],
  },
  {
    id: 'taco-acai-bowl',
    name: 'Açaí com xarope (tigela tradicional)',
    category: 'Pratos BR',
    kcalPer100g: 110,
    proteinPer100g: 1.4,
    carbsPer100g: 19.5,
    fatPer100g: 3.1,
    servings: [
      { label: 'Copo 300ml (280g)', grams: 280 },
      { label: 'Tigela 500ml (450g)', grams: 450 },
    ],
    aliases: ['acai'],
  },
  {
    id: 'taco-pao-de-queijo',
    name: 'Pão de queijo assado',
    category: 'Pratos BR',
    kcalPer100g: 363,
    proteinPer100g: 5.1,
    carbsPer100g: 34.2,
    fatPer100g: 24.6,
    servings: [
      { label: '1 unidade média (40g)', grams: 40 },
      { label: '3 unidades (120g)', grams: 120 },
    ],
    aliases: ['cafe', 'lanche'],
  },
  {
    id: 'taco-cafe-preto',
    name: 'Café coado (sem açúcar)',
    category: 'Pratos BR',
    kcalPer100g: 2,
    proteinPer100g: 0.1,
    carbsPer100g: 0,
    fatPer100g: 0,
    servings: [{ label: '1 xícara (150ml)', grams: 150 }],
    aliases: ['cafe', 'expresso'],
  },
];

interface IndexedTacoFood {
  item: TacoFoodItem;
  normalizedName: string;
  normalizedAliases: string[];
}

let cachedIndex: IndexedTacoFood[] | null = null;

function getTacoIndex(): IndexedTacoFood[] {
  if (!cachedIndex) {
    cachedIndex = TACO_FOODS.map((item) => ({
      item,
      normalizedName: normalizeSearchText(item.name),
      normalizedAliases: (item.aliases ?? []).map(normalizeSearchText),
    }));
  }
  return cachedIndex;
}

/**
 * Instant (<5ms) accent-insensitive offline search over the TACO catalog.
 */
export function searchTacoFoods(query: string, limit = 30): TacoFoodItem[] {
  const norm = normalizeSearchText(query);
  const index = getTacoIndex();
  if (!norm) {
    return TACO_FOODS.slice(0, limit);
  }

  const tokens = norm.split(' ').filter(Boolean);
  const scored: Array<{ item: TacoFoodItem; score: number }> = [];

  for (const entry of index) {
    const { normalizedName, normalizedAliases, item } = entry;
    let score = 0;

    if (normalizedName === norm) {
      score = 100;
    } else if (normalizedName.startsWith(norm)) {
      score = 80;
    } else if (normalizedName.includes(norm)) {
      score = 60;
    } else if (tokens.every((t) => normalizedName.includes(t))) {
      score = 50;
    } else if (normalizedAliases.some((a) => a.includes(norm))) {
      score = 40;
    } else if (
      tokens.every(
        (t) =>
          normalizedName.includes(t) ||
          normalizedAliases.some((a) => a.includes(t))
      )
    ) {
      score = 30;
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}

export function getTacoFoodById(id: string): TacoFoodItem | null {
  return TACO_FOODS.find((f) => f.id === id) ?? null;
}
