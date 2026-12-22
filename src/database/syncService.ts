import type { CloudSyncSummary } from '../types';
import { getNeonClient, isNeonConfigured, type NeonQueryClient } from './neonClient';
import { POSTGRES_SCHEMA_STATEMENTS } from './postgresSchema';
import type { AppDatabase, SqlParam } from './types';

function nowIso(): string {
  return new Date().toISOString();
}

const PUSH_BATCH_SIZE = 40;

interface SyncTableSpec {
  table: string;
  columns: readonly string[];
  hasSyncStatus: boolean;
  hasUpdatedAt: boolean;
  userScopedColumn?: 'user_id' | 'id';
  /** Parent join filter for child tables without direct user_id */
  pullWherePg?: string;
}

const SYNC_TABLES_FK_ORDER: readonly SyncTableSpec[] = [
  {
    table: 'users',
    columns: [
      'id',
      'name',
      'email',
      'password_hash',
      'password_salt',
      'goal',
      'created_at',
      'updated_at',
    ],
    hasSyncStatus: false,
    hasUpdatedAt: true,
    userScopedColumn: 'id',
  },
  {
    table: 'exercises',
    columns: [
      'id',
      'user_id',
      'name',
      'muscle_group',
      'secondary_muscles',
      'equipment',
      'default_weight_mode',
      'is_custom',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg: '(user_id IS NULL OR user_id = $1)',
  },
  {
    table: 'routines',
    columns: [
      'id',
      'user_id',
      'name',
      'split_type',
      'description',
      'is_active',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'routine_days',
    columns: [
      'id',
      'routine_id',
      'name',
      'day_order',
      'focus_muscles',
      'estimated_minutes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg: 'routine_id IN (SELECT id FROM routines WHERE user_id = $1)',
  },
  {
    table: 'routine_exercises',
    columns: [
      'id',
      'routine_day_id',
      'exercise_id',
      'order_index',
      'target_sets',
      'rep_min',
      'rep_max',
      'rest_seconds',
      'weight_mode',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg:
      'routine_day_id IN (SELECT rd.id FROM routine_days rd INNER JOIN routines r ON r.id = rd.routine_id WHERE r.user_id = $1)',
  },
  {
    table: 'workout_sessions',
    columns: [
      'id',
      'user_id',
      'routine_id',
      'routine_day_id',
      'title',
      'started_at',
      'finished_at',
      'duration_seconds',
      'total_tonnage',
      'total_valid_sets',
      'notes',
      'status',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'workout_session_exercises',
    columns: [
      'id',
      'session_id',
      'exercise_id',
      'original_exercise_id',
      'routine_exercise_id',
      'order_index',
      'target_sets',
      'rep_min',
      'rep_max',
      'rest_seconds',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg: 'session_id IN (SELECT id FROM workout_sessions WHERE user_id = $1)',
  },
  {
    table: 'workout_sets',
    columns: [
      'id',
      'session_id',
      'session_exercise_id',
      'exercise_id',
      'set_order',
      'set_type',
      'weight',
      'weight_mode',
      'effective_weight',
      'reps',
      'rpe',
      'rir',
      'completed',
      'completed_at',
      'estimated_1rm',
      'volume',
      'is_pr_weight',
      'is_pr_1rm',
      'is_pr_volume',
      'is_pr_reps',
      'sync_status',
      'created_at',
      'updated_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg: 'session_id IN (SELECT id FROM workout_sessions WHERE user_id = $1)',
  },
  {
    table: 'body_measurements',
    columns: [
      'id',
      'user_id',
      'measured_at',
      'weight_kg',
      'body_fat_pct',
      'arm_cm',
      'chest_cm',
      'waist_cm',
      'thigh_cm',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'cardio_sessions',
    columns: [
      'id',
      'user_id',
      'performed_at',
      'modality',
      'duration_minutes',
      'distance_km',
      'intensity',
      'calories_est',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'nutrition_profiles',
    columns: [
      'id',
      'user_id',
      'diet_goal',
      'cycling_enabled',
      'calories_training_day',
      'calories_rest_day',
      'protein_g',
      'carbs_training_g',
      'carbs_rest_g',
      'fat_g',
      'water_ml_target',
      'creatine_enabled',
      'target_weekly_rate_kg',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'custom_foods',
    columns: [
      'id',
      'user_id',
      'name',
      'normalized_name',
      'brand',
      'barcode',
      'source',
      'kcal_per_100g',
      'protein_per_100g',
      'carbs_per_100g',
      'fat_per_100g',
      'default_serving_g',
      'default_serving_label',
      'use_count',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'favorite_meals',
    columns: [
      'id',
      'user_id',
      'name',
      'default_slot',
      'total_kcal',
      'total_protein_g',
      'total_carbs_g',
      'total_fat_g',
      'use_count',
      'last_used_at',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'favorite_meal_items',
    columns: [
      'id',
      'favorite_meal_id',
      'food_ref_type',
      'food_ref_id',
      'food_name',
      'grams',
      'serving_label',
      'kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'sort_order',
    ],
    hasSyncStatus: false,
    hasUpdatedAt: false,
    pullWherePg: 'favorite_meal_id IN (SELECT id FROM favorite_meals WHERE user_id = $1)',
  },
  {
    table: 'meal_logs',
    columns: [
      'id',
      'user_id',
      'logged_date',
      'logged_at',
      'meal_slot',
      'title',
      'source',
      'favorite_meal_id',
      'total_kcal',
      'total_protein_g',
      'total_carbs_g',
      'total_fat_g',
      'photo_local_uri',
      'ai_context_note',
      'ai_confidence',
      'portion_multiplier',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
  {
    table: 'meal_items',
    columns: [
      'id',
      'meal_log_id',
      'food_ref_type',
      'food_ref_id',
      'food_name',
      'grams',
      'serving_label',
      'kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'sort_order',
      'sync_status',
      'created_at',
      'updated_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    pullWherePg: 'meal_log_id IN (SELECT id FROM meal_logs WHERE user_id = $1)',
  },
  {
    table: 'daily_habit_logs',
    columns: [
      'id',
      'user_id',
      'log_date',
      'water_ml',
      'creatine_taken',
      'day_type_override',
      'readiness_score',
      'notes',
      'sync_status',
      'created_at',
      'updated_at',
    ],
    hasSyncStatus: true,
    hasUpdatedAt: true,
    userScopedColumn: 'user_id',
  },
];

let remoteSchemaReady = false;
let inFlightSync: Promise<SyncRunResult> | null = null;

export interface SyncRunResult {
  status: 'synced' | 'offline' | 'unconfigured' | 'error';
  pushedRows: number;
  pulledRows: number;
  pendingRemaining: number;
  lastSyncedAt: string | null;
  error?: string;
}

function toSqlParam(val: unknown): SqlParam {
  if (val === undefined || val === null) return null;
  if (typeof val === 'string' || typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return String(val);
}

export async function ensurePostgresSchema(
  client: NeonQueryClient
): Promise<void> {
  if (remoteSchemaReady) return;
  for (const stmt of POSTGRES_SCHEMA_STATEMENTS) {
    await client.query(stmt);
  }
  remoteSchemaReady = true;
}

export function resetRemoteSchemaCache(): void {
  remoteSchemaReady = false;
}

export async function countPendingSyncRows(db: AppDatabase): Promise<number> {
  let total = 0;
  for (const spec of SYNC_TABLES_FK_ORDER) {
    if (!spec.hasSyncStatus) continue;
    const row = await db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${spec.table} WHERE sync_status != 'synced'`
    );
    total += Number(row?.cnt ?? 0);
  }
  return total;
}

export async function getLastSyncedAt(db: AppDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM schema_meta WHERE key = 'neon_last_synced_at'`
  );
  return row?.value ?? null;
}

/**
 * Builds a multi-row PostgreSQL INSERT ... ON CONFLICT DO UPDATE statement
 * so batches of up to 40 rows push in a single HTTP request (~30x faster on mobile).
 */
function buildPgBatchUpsertSql(spec: SyncTableSpec, rowCount: number): string {
  const cols = spec.columns;
  const colCount = cols.length;
  const tuples: string[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    const base = r * colCount;
    const placeholders = cols.map((_, c) => `$${base + c + 1}`).join(', ');
    tuples.push(`(${placeholders})`);
  }

  const updateCols = cols
    .filter((c) => c !== 'id')
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(', ');

  // Special handling for tables with secondary UNIQUE constraints besides id
  const conflictTarget =
    spec.table === 'nutrition_profiles'
      ? '(user_id)'
      : spec.table === 'daily_habit_logs'
      ? '(user_id, log_date)'
      : spec.table === 'users'
      ? '(email)'
      : '(id)';

  const updateColsFiltered =
    conflictTarget === '(id)'
      ? updateCols
      : cols
          .filter((c) => c !== 'id')
          .map((c) => `${c} = EXCLUDED.${c}`)
          .join(', ');

  if (spec.hasUpdatedAt) {
    return `INSERT INTO ${spec.table} (${cols.join(', ')})
            VALUES ${tuples.join(', ')}
            ON CONFLICT ${conflictTarget} DO UPDATE SET ${updateColsFiltered}
            WHERE EXCLUDED.updated_at >= ${spec.table}.updated_at`;
  }

  return `INSERT INTO ${spec.table} (${cols.join(', ')})
          VALUES ${tuples.join(', ')}
          ON CONFLICT ${conflictTarget} DO UPDATE SET ${updateColsFiltered}`;
}

async function pushTablePendingRows(
  db: AppDatabase,
  pg: NeonQueryClient,
  spec: SyncTableSpec
): Promise<number> {
  let rows: Array<Record<string, unknown>> = [];

  if (spec.table === 'users') {
    // Always push all local users first so every user_id FK exists on Neon
    rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT ${spec.columns.join(', ')} FROM users`
    );
  } else if (spec.table === 'favorite_meal_items') {
    rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT fmi.${spec.columns.join(', fmi.')}
       FROM favorite_meal_items fmi
       INNER JOIN favorite_meals fm ON fm.id = fmi.favorite_meal_id`
    );
  } else if (spec.hasSyncStatus) {
    rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT ${spec.columns.join(', ')} FROM ${spec.table} WHERE sync_status != 'synced'`
    );
  }

  if (rows.length === 0) return 0;

  let pushed = 0;

  for (let offset = 0; offset < rows.length; offset += PUSH_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + PUSH_BATCH_SIZE);
    const batchSql = buildPgBatchUpsertSql(spec, batch.length);
    const params: SqlParam[] = [];
    const pushedIds: string[] = [];

    for (const row of batch) {
      for (const col of spec.columns) {
        if (col === 'sync_status') {
          params.push('synced');
        } else {
          params.push(toSqlParam(row[col]));
        }
      }
      if (typeof row.id === 'string') {
        pushedIds.push(row.id);
      }
    }

    await pg.query(batchSql, params);
    pushed += batch.length;

    if (spec.hasSyncStatus && pushedIds.length > 0) {
      const idPlaceholders = pushedIds.map(() => '?').join(', ');
      await db.runAsync(
        `UPDATE ${spec.table} SET sync_status = 'synced' WHERE id IN (${idPlaceholders})`,
        pushedIds
      );
    }
  }

  return pushed;
}

async function pullTableRemoteRows(
  db: AppDatabase,
  pg: NeonQueryClient,
  spec: SyncTableSpec,
  activeUserId: string
): Promise<number> {
  let whereClause = '';
  const params: SqlParam[] = [activeUserId];

  if (spec.userScopedColumn) {
    whereClause = `${spec.userScopedColumn} = $1`;
  } else if (spec.pullWherePg) {
    whereClause = spec.pullWherePg;
  } else {
    return 0;
  }

  const remoteRows = await pg.query<Record<string, unknown>>(
    `SELECT ${spec.columns.join(', ')} FROM ${spec.table} WHERE ${whereClause}`,
    params
  );
  if (remoteRows.length === 0) return 0;

  let pulled = 0;
  const placeholders = spec.columns.map(() => '?').join(', ');
  const insertSql = `INSERT OR REPLACE INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${placeholders})`;

  await db.withTransactionAsync(async () => {
    for (const remote of remoteRows) {
      const remoteId = typeof remote.id === 'string' ? remote.id : null;
      if (!remoteId) continue;

      if (spec.hasUpdatedAt) {
        const local = await db.getFirstAsync<{
          updated_at: string;
        }>(`SELECT updated_at FROM ${spec.table} WHERE id = ?`, [remoteId]);

        const remoteUpdated = String(remote.updated_at ?? '');
        if (local && local.updated_at >= remoteUpdated) {
          continue;
        }
      }

      const values = spec.columns.map((col) => {
        if (col === 'sync_status') return 'synced';
        return toSqlParam(remote[col]);
      });

      await db.runAsync(insertSql, values);
      pulled += 1;
    }
  });

  return pulled;
}

function isLikelyNetworkError(err: unknown): boolean {
  const msg =
    err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('failed to fetch') ||
    msg.includes('connecting to database') ||
    msg.includes('socket') ||
    msg.includes('timeout') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('offline') ||
    msg.includes('abort')
  );
}

/**
 * Runs a full offline-resilient bi-directional sync:
 * 1. Ensures PostgreSQL schema on Neon exists.
 * 2. Pushes local pending changes in 40-row HTTP batches (LWW by updated_at) in FK order.
 * 3. Pulls remote updates for activeUserId into local SQLite inside transactions.
 * Never throws on offline/network errors so the app stays 100% usable offline.
 */
export async function syncWithNeon(
  db: AppDatabase,
  activeUserId: string | null,
  overrideUrl?: string
): Promise<SyncRunResult> {
  if (inFlightSync) {
    return inFlightSync;
  }

  const run = async (): Promise<SyncRunResult> => {
    const client = getNeonClient(overrideUrl);
    if (!client) {
      const pending = await countPendingSyncRows(db);
      return {
        status: 'unconfigured',
        pushedRows: 0,
        pulledRows: 0,
        pendingRemaining: pending,
        lastSyncedAt: await getLastSyncedAt(db),
      };
    }

    try {
      await ensurePostgresSchema(client);

      let pushedRows = 0;
      for (const spec of SYNC_TABLES_FK_ORDER) {
        pushedRows += await pushTablePendingRows(db, client, spec);
      }

      let pulledRows = 0;
      if (activeUserId) {
        await db.execAsync('PRAGMA foreign_keys = OFF;');
        try {
          for (const spec of SYNC_TABLES_FK_ORDER) {
            pulledRows += await pullTableRemoteRows(db, client, spec, activeUserId);
          }
        } finally {
          await db.execAsync('PRAGMA foreign_keys = ON;');
        }
      }

      const ts = nowIso();
      await db.runAsync(
        `INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('neon_last_synced_at', ?)`,
        [ts]
      );

      const pendingRemaining = await countPendingSyncRows(db);
      return {
        status: 'synced',
        pushedRows,
        pulledRows,
        pendingRemaining,
        lastSyncedAt: ts,
      };
    } catch (err) {
      const pendingRemaining = await countPendingSyncRows(db);
      const lastSyncedAt = await getLastSyncedAt(db);
      const message = err instanceof Error ? err.message : 'Erro de sincronização';
      return {
        status: isLikelyNetworkError(err) ? 'offline' : 'error',
        pushedRows: 0,
        pulledRows: 0,
        pendingRemaining,
        lastSyncedAt,
        error: message,
      };
    }
  };

  inFlightSync = run().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

export async function getInitialSyncSummary(
  db: AppDatabase
): Promise<CloudSyncSummary> {
  const configured = isNeonConfigured();
  const [pendingCount, lastSyncedAt] = await Promise.all([
    countPendingSyncRows(db),
    getLastSyncedAt(db),
  ]);
  return {
    state: configured ? 'idle' : 'offline',
    configured,
    pendingCount,
    lastSyncedAt,
    lastError: null,
  };
}
