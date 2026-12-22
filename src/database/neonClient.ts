import { neon } from '@neondatabase/serverless';
import type { SqlParam } from './types';

export interface NeonQueryClient {
  query<T = Record<string, unknown>>(
    sqlText: string,
    params?: SqlParam[]
  ): Promise<T[]>;
}

let cachedUrl: string | null = null;
let cachedClient: NeonQueryClient | null = null;

/**
 * Resolves the Neon PostgreSQL connection string from Expo public env (mobile/web)
 * or standard Node DATABASE_URL (scripts/CI).
 */
export function getNeonDatabaseUrl(): string | null {
  const envObj =
    typeof process !== 'undefined' && process.env ? process.env : undefined;
  const raw =
    envObj?.EXPO_PUBLIC_DATABASE_URL?.trim() ||
    envObj?.DATABASE_URL?.trim() ||
    '';
  if (!raw || !raw.startsWith('postgres')) {
    return null;
  }
  return raw;
}

export function isNeonConfigured(): boolean {
  return getNeonDatabaseUrl() !== null;
}

/**
 * Creates a lightweight HTTP-based Neon serverless client that works across
 * React Native (Android/iOS), Expo Web, and Node.js without raw TCP sockets.
 */
export function getNeonClient(overrideUrl?: string): NeonQueryClient | null {
  const url = overrideUrl?.trim() || getNeonDatabaseUrl();
  if (!url) return null;

  if (cachedClient && cachedUrl === url) {
    return cachedClient;
  }

  const sql = neon(url);
  const client: NeonQueryClient = {
    async query<T = Record<string, unknown>>(
      sqlText: string,
      params: SqlParam[] = []
    ): Promise<T[]> {
      const rows = await sql.query(sqlText, params);
      return rows as unknown as T[];
    },
  };

  cachedUrl = url;
  cachedClient = client;
  return client;
}

export async function checkNeonConnectivity(
  overrideUrl?: string
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const client = getNeonClient(overrideUrl);
  if (!client) {
    return { ok: false, latencyMs: 0, error: 'DATABASE_URL não configurada' };
  }
  const start = Date.now();
  try {
    await client.query('SELECT 1 AS ok');
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Sem conexão com Neon',
    };
  }
}
