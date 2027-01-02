import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { getDatabase } from '../database';
import type { AiMealEstimateResult } from '../types';
import { generateId, parseAndSanitizeAiMealJson } from '../utils';

const GEMINI_API_KEY_META = 'gemini_api_key_v1';
const GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
] as const;
const REQUEST_TIMEOUT_MS = 35000;

export type AiPhotoErrorCode =
  | 'CANCELED'
  | 'PERMISSION_DENIED'
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'OFFLINE'
  | 'RATE_LIMIT'
  | 'AI_PARSE_ERROR';

export class NutritionAiError extends Error {
  readonly code: AiPhotoErrorCode;

  constructor(code: AiPhotoErrorCode, message: string) {
    super(message);
    this.name = 'NutritionAiError';
    this.code = code;
  }
}

export interface CompressedMealPhoto {
  uri: string;
  base64: string;
  width: number;
  height: number;
}

/**
 * Resolves the Gemini API key:
 * 1. User-configured key stored locally in SQLite schema_meta (editable anytime inside the app).
 * 2. Fallback to EXPO_PUBLIC_GEMINI_API_KEY environment variable (.env.local).
 */
export async function getConfiguredGeminiApiKey(): Promise<string | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      `SELECT value FROM schema_meta WHERE key = ?`,
      [GEMINI_API_KEY_META]
    );
    const localKey = row?.value?.trim();
    if (localKey) return localKey;
  } catch {
    // Ignore DB read issues and check env
  }

  const envObj =
    typeof process !== 'undefined' && process.env ? process.env : undefined;
  const envKey = envObj?.EXPO_PUBLIC_GEMINI_API_KEY?.trim() || '';
  return envKey.length > 10 ? envKey : null;
}

export async function saveCustomGeminiApiKey(apiKey: string): Promise<void> {
  const db = await getDatabase();
  const clean = apiKey.trim();
  if (!clean) {
    await db.runAsync(`DELETE FROM schema_meta WHERE key = ?`, [GEMINI_API_KEY_META]);
    return;
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)`,
    [GEMINI_API_KEY_META, clean]
  );
}

export async function hasGeminiApiKeyConfigured(): Promise<boolean> {
  const key = await getConfiguredGeminiApiKey();
  return Boolean(key);
}

/**
 * Captures a meal photo from the camera or gallery and compresses it locally
 * to ~800px width JPEG (~60-120 KB) before any network call.
 */
export async function pickAndCompressMealPhoto(
  source: 'camera' | 'gallery'
): Promise<CompressedMealPhoto> {
  if (source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new NutritionAiError(
        'PERMISSION_DENIED',
        'Permissão da câmera não concedida. Ative nas configurações do celular ou escolha da galeria.'
      );
    }
  } else if (source === 'gallery' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new NutritionAiError(
        'PERMISSION_DENIED',
        'Permissão da galeria não concedida. Ative nas configurações do celular.'
      );
    }
  }

  const pickerOptions: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.85,
  };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(pickerOptions)
      : await ImagePicker.launchImageLibraryAsync(pickerOptions);

  if (result.canceled || !result.assets || result.assets.length === 0) {
    throw new NutritionAiError('CANCELED', 'Captura cancelada.');
  }

  const asset = result.assets[0]!;
  // Resize down to max width 800px only if image is wider than 800px
  const actions: ImageManipulator.Action[] =
    asset.width && asset.width > 800 ? [{ resize: { width: 800 } }] : [];

  const manipulated = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: 0.72,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });

  if (!manipulated.base64) {
    throw new NutritionAiError(
      'AI_PARSE_ERROR',
      'Não foi possível processar a imagem selecionada.'
    );
  }

  return {
    uri: manipulated.uri,
    base64: manipulated.base64,
    width: manipulated.width,
    height: manipulated.height,
  };
}

/**
 * Copies the compressed meal photo into persistent app storage on native devices
 * once the user confirms saving the meal.
 */
export async function persistMealPhotoLocally(tempUri: string): Promise<string> {
  if (Platform.OS === 'web' || !tempUri) {
    return tempUri;
  }
  try {
    const dir = new Directory(Paths.document, 'meal_photos');
    if (!dir.exists) {
      dir.create();
    }
    const dest = new File(dir, `meal_${generateId()}.jpg`);
    const src = new File(tempUri);
    if (src.exists) {
      src.copy(dest);
      return dest.uri;
    }
    return tempUri;
  } catch {
    return tempUri;
  }
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    mealTitle: {
      type: 'STRING',
      description: 'Nome curto em português do prato (ex: Prato feito: Frango grelhado, arroz e feijão)',
    },
    overallConfidence: {
      type: 'STRING',
      enum: ['high', 'medium', 'low'],
    },
    notes: {
      type: 'STRING',
      description: 'Breve premissa adotada sobre preparo/óleo/porção em português (máx 120 caracteres)',
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: {
            type: 'STRING',
            description: 'Nome do alimento em português brasileiro (padrão Tabela TACO)',
          },
          estimatedGrams: {
            type: 'NUMBER',
            description: 'Peso estimado da porção visível em gramas',
          },
          servingLabel: {
            type: 'STRING',
            description: 'Medida caseira brasileira equivalente (ex: 4 col. sopa, 1 concha média, 1 filé médio)',
          },
          kcal: { type: 'NUMBER' },
          proteinG: { type: 'NUMBER' },
          carbsG: { type: 'NUMBER' },
          fatG: { type: 'NUMBER' },
          confidence: {
            type: 'STRING',
            enum: ['high', 'medium', 'low'],
          },
        },
        required: [
          'name',
          'estimatedGrams',
          'servingLabel',
          'kcal',
          'proteinG',
          'carbsG',
          'fatG',
          'confidence',
        ],
      },
    },
  },
  required: ['mealTitle', 'overallConfidence', 'notes', 'items'],
};

function buildBrazilianNutritionPrompt(userContext: string): string {
  const cleanContext = userContext.trim();
  return [
    'Você é um nutricionista esportivo brasileiro especialista em composição alimentar (Tabela TACO / UNICAMP) para praticantes de musculação.',
    'Analise a foto desta refeição e identifique cada alimento separadamente, estimando peso em gramas (alimento pronto/cozido), medida caseira brasileira e macronutrientes reais (kcal, proteína, carboidrato e gordura).',
    'Regras obrigatórias:',
    '1. Use nomes naturais do Brasil (ex: Arroz branco cozido, Feijão carioca cozido, Peito de frango grelhado, Patinho moído, Ovo cozido, Cuscuz, Tapioca, Batata-doce).',
    '2. Estime porções realistas baseadas no tamanho padrão de prato brasileiro (~26-28cm de diâmetro) ou marmita.',
    '3. Se houver óleo/azeite/molho visível ou informado no contexto, inclua como item separado ou reflita na gordura.',
    '4. Garanta consistência matemática entre calorias e macros (kcal ≈ 4*proteína + 4*carbo + 9*gordura).',
    cleanContext
      ? `5. CONTEXTO INFORMADO PELO USUÁRIO (prioridade máxima): "${cleanContext}".`
      : '5. Nenhum contexto extra foi informado; assuma preparo caseiro padrão sem excesso de óleo.',
  ].join('\n');
}

function isOfflineFetchError(err: unknown): boolean {
  const msg =
    err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch') ||
    msg.includes('offline') ||
    msg.includes('abort') ||
    msg.includes('timeout') ||
    msg.includes('internet')
  );
}

/**
 * Calls Google Gemini Multimodal API (gemini-2.5-flash -> gemini-2.0-flash fallback)
 * with Structured Output JSON Schema to estimate calories & macros from a meal photo.
 */
export async function analyzeMealPhotoWithGemini(params: {
  base64Jpeg: string;
  userContext?: string;
}): Promise<AiMealEstimateResult> {
  const apiKey = await getConfiguredGeminiApiKey();
  if (!apiKey) {
    throw new NutritionAiError(
      'MISSING_API_KEY',
      'Configure sua chave gratuita da API Google Gemini para analisar pratos por foto.'
    );
  }

  const prompt = buildBrazilianNutritionPrompt(params.userContext ?? '');
  let lastErr: unknown = null;

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: 'image/jpeg',
                    data: params.base64Jpeg,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        if (response.status === 400 || response.status === 403 || response.status === 401) {
          if (errBody.toLowerCase().includes('api_key') || errBody.toLowerCase().includes('key not valid') || response.status === 401 || response.status === 403) {
            throw new NutritionAiError(
              'INVALID_API_KEY',
              'Chave da API Gemini inválida ou sem permissão. Verifique a chave configurada.'
            );
          }
        }
        if (response.status === 429) {
          throw new NutritionAiError(
            'RATE_LIMIT',
            'Limite temporário de requisições da API Gemini atingido. Aguarde alguns segundos ou use a busca TACO.'
          );
        }
        // If 404 (model unavailable on region/account) or 5xx (temporary overload), try next model in GEMINI_MODELS
        if (response.status === 404 || response.status >= 500) {
          lastErr = new Error(`Model ${model} unavailable (${response.status})`);
          continue;
        }
        throw new NutritionAiError(
          'AI_PARSE_ERROR',
          `Erro na API Gemini (HTTP ${response.status}). Use a busca TACO ou Quick Add.`
        );
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; thought?: boolean }>;
          };
        }>;
      };

      const parts = payload.candidates?.[0]?.content?.parts ?? [];
      const nonThoughtPart = [...parts]
        .reverse()
        .find((p) => typeof p.text === 'string' && p.text.trim().length > 0 && !p.thought);
      const rawJsonText = nonThoughtPart?.text ?? parts[0]?.text ?? '';

      if (!rawJsonText) {
        throw new NutritionAiError(
          'AI_PARSE_ERROR',
          'A IA não conseguiu identificar alimentos claros na foto. Tente outra foto ou busque na TACO.'
        );
      }

      return parseAndSanitizeAiMealJson(rawJsonText);
    } catch (err) {
      if (err instanceof NutritionAiError) {
        throw err;
      }
      if (isOfflineFetchError(err)) {
        throw new NutritionAiError(
          'OFFLINE',
          'Sem conexão com a internet para análise por IA agora. Use a Tabela TACO offline ou Quick Add.'
        );
      }
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new NutritionAiError(
    'AI_PARSE_ERROR',
    lastErr instanceof Error
      ? lastErr.message
      : 'Não foi possível analisar a foto no momento.'
  );
}
