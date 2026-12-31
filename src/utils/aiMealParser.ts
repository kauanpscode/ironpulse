import type { AiMealEstimatedItem, AiMealEstimateResult } from '../types';
import { round2, scaleFoodMacros } from './calculations';
import { generateId } from './id';

interface RawAiItem {
  name?: unknown;
  estimatedGrams?: unknown;
  servingLabel?: unknown;
  kcal?: unknown;
  proteinG?: unknown;
  carbsG?: unknown;
  fatG?: unknown;
  confidence?: unknown;
}

interface RawAiResponse {
  mealTitle?: unknown;
  overallConfidence?: unknown;
  notes?: unknown;
  items?: unknown;
}

function toSafePositive(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function toConfidence(val: unknown): 'high' | 'medium' | 'low' {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

/**
 * Parses and validates the Gemini Flash JSON output, reconciling macro-calorie
 * consistency and precomputing per-100g densities for instant user editing.
 */
export function parseAndSanitizeAiMealJson(
  rawInput: string | unknown
): AiMealEstimateResult {
  const parsed: RawAiResponse =
    typeof rawInput === 'string'
      ? (JSON.parse(stripJsonCodeFences(rawInput)) as RawAiResponse)
      : ((rawInput ?? {}) as RawAiResponse);

  const rawItems = Array.isArray(parsed.items)
    ? (parsed.items as RawAiItem[])
    : [];

  const items: AiMealEstimatedItem[] = [];

  for (const raw of rawItems) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) continue;

    const grams = Math.max(5, Math.round(toSafePositive(raw.estimatedGrams, 100)));
    const proteinG = round2(toSafePositive(raw.proteinG, 0));
    const carbsG = round2(toSafePositive(raw.carbsG, 0));
    const fatG = round2(toSafePositive(raw.fatG, 0));

    const macroKcal = proteinG * 4 + carbsG * 4 + fatG * 9;
    let kcal = Math.round(toSafePositive(raw.kcal, macroKcal));

    // Reconcile hallucinated calorie outliers (>35% drift from Atwater 4-4-9 macros)
    if (macroKcal > 15) {
      const driftRatio = Math.abs(kcal - macroKcal) / macroKcal;
      if (kcal <= 0 || driftRatio > 0.35) {
        kcal = Math.round(macroKcal);
      }
    }

    const factor = 100 / grams;
    const kcalPer100g = round2(kcal * factor);
    const proteinPer100g = round2(proteinG * factor);
    const carbsPer100g = round2(carbsG * factor);
    const fatPer100g = round2(fatG * factor);

    const servingLabel =
      typeof raw.servingLabel === 'string' && raw.servingLabel.trim().length > 0
        ? raw.servingLabel.trim()
        : `${grams}g`;

    items.push({
      id: generateId(),
      name,
      estimatedGrams: grams,
      baseGrams: grams,
      servingLabel,
      kcal,
      proteinG,
      carbsG,
      fatG,
      kcalPer100g,
      proteinPer100g,
      carbsPer100g,
      fatPer100g,
      confidence: toConfidence(raw.confidence),
      foodRefType: 'ai_estimated',
      foodRefId: null,
    });
  }

  if (items.length === 0) {
    throw new Error('Nenhum alimento identificado na foto.');
  }

  const mealTitle =
    typeof parsed.mealTitle === 'string' && parsed.mealTitle.trim().length > 0
      ? parsed.mealTitle.trim()
      : items
          .slice(0, 3)
          .map((i) => i.name)
          .join(' + ');

  const notes =
    typeof parsed.notes === 'string' ? parsed.notes.trim() : '';

  return {
    mealTitle,
    overallConfidence: toConfidence(parsed.overallConfidence),
    notes,
    items,
  };
}

/**
 * Applies global portion shortcut (-25% = 0.75, Padrão = 1.0, +25% = 1.25)
 * relative to each item's baseGrams so toggling back to Padrão never drifts.
 */
export function applyPortionMultiplierToItems(
  items: readonly AiMealEstimatedItem[],
  multiplier: number
): AiMealEstimatedItem[] {
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  return items.map((item) => {
    const nextGrams = Math.max(1, Math.round(item.baseGrams * safeMult));
    const scaled = scaleFoodMacros(
      item.kcalPer100g,
      item.proteinPer100g,
      item.carbsPer100g,
      item.fatPer100g,
      nextGrams
    );
    return {
      ...item,
      estimatedGrams: nextGrams,
      servingLabel: `${nextGrams}g`,
      kcal: scaled.kcal,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
    };
  });
}

/**
 * Updates a single item's gram amount and rebases baseGrams against currentMultiplier.
 */
export function updateAiItemGrams(
  item: AiMealEstimatedItem,
  newGrams: number,
  currentMultiplier = 1
): AiMealEstimatedItem {
  const safeGrams = Math.max(0, round2(newGrams));
  const safeMult = currentMultiplier > 0 ? currentMultiplier : 1;
  const scaled = scaleFoodMacros(
    item.kcalPer100g,
    item.proteinPer100g,
    item.carbsPer100g,
    item.fatPer100g,
    safeGrams
  );
  return {
    ...item,
    estimatedGrams: safeGrams,
    baseGrams: round2(safeGrams / safeMult),
    servingLabel: `${Math.round(safeGrams)}g`,
    kcal: scaled.kcal,
    proteinG: scaled.proteinG,
    carbsG: scaled.carbsG,
    fatG: scaled.fatG,
  };
}
