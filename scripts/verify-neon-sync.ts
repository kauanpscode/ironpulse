import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type SqlDatabase } from 'sql.js';
import { SCHEMA_STATEMENTS } from '../src/database/schema.ts';
import { getNeonClient } from '../src/database/neonClient.ts';
import {
  countPendingSyncRows,
  ensurePostgresSchema,
  resetRemoteSchemaCache,
  syncWithNeon,
} from '../src/database/syncService.ts';
import type { AppDatabase, SqlParam } from '../src/database/types.ts';

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

class NodeSqlJsAdapter implements AppDatabase {
  private db: SqlDatabase;
  constructor(db: SqlDatabase) {
    this.db = db;
  }
  async execAsync(source: string): Promise<void> {
    this.db.run(source);
  }
  async runAsync(source: string, params?: SqlParam[]): Promise<unknown> {
    if (params && params.length > 0) this.db.run(source, params);
    else this.db.run(source);
    return { changes: this.db.getRowsModified() };
  }
  async getFirstAsync<T>(source: string, params?: SqlParam[]): Promise<T | null> {
    const rows = await this.getAllAsync<T>(source, params);
    return rows[0] ?? null;
  }
  async getAllAsync<T>(source: string, params?: SqlParam[]): Promise<T[]> {
    const stmt = this.db.prepare(source);
    try {
      if (params && params.length > 0) stmt.bind(params);
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as unknown as T);
      return out;
    } finally {
      stmt.free();
    }
  }
  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.db.run('BEGIN TRANSACTION;');
    try {
      await task();
      this.db.run('COMMIT;');
    } catch (err) {
      this.db.run('ROLLBACK;');
      throw err;
    }
  }
}

async function createFreshLocalSqlite(
  SQL: Awaited<ReturnType<typeof initSqlJs>>
): Promise<AppDatabase> {
  const adapter = new NodeSqlJsAdapter(new SQL.Database());
  for (const stmt of SCHEMA_STATEMENTS) {
    await adapter.execAsync(stmt);
  }
  return adapter;
}

async function main(): Promise<void> {
  loadEnvLocal();
  const dbUrl = process.env.DATABASE_URL || process.env.EXPO_PUBLIC_DATABASE_URL;
  assert.ok(dbUrl, 'DATABASE_URL must be configured in .env.local');

  const pg = getNeonClient(dbUrl);
  assert.ok(pg, 'Failed to create Neon client');

  // 1. Provision full PostgreSQL schema on live Neon DB
  await ensurePostgresSchema(pg);
  const pgTables = await pg.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
  );
  const tableNames = pgTables.map((t) => t.tablename);
  for (const expected of [
    'users',
    'exercises',
    'routines',
    'workout_sessions',
    'workout_sets',
    'body_measurements',
    'cardio_sessions',
    'nutrition_profiles',
    'custom_foods',
    'meal_logs',
    'meal_items',
    'favorite_meals',
    'favorite_meal_items',
    'daily_habit_logs',
  ]) {
    assert.ok(tableNames.includes(expected), `Missing Neon Postgres table: ${expected}`);
  }

  // 2. Simulate Device A offline writes -> offline sync gracefully queues pending rows
  const SQL = await initSqlJs();
  const deviceA = await createFreshLocalSqlite(SQL);
  const ts = new Date().toISOString();
  const secondaryUserId = `e2e-secondary-${Date.now()}`;
  const testUserId = `e2e-user-${Date.now()}`;
  const testMealId = `e2e-meal-${Date.now()}`;
  const testItemId = `e2e-item-${Date.now()}`;
  const testHabitId = `e2e-habit-${Date.now()}`;

  // Insert a secondary local user + pending profile to verify multi-user FK safety during sync
  await deviceA.runAsync(
    `INSERT INTO users (id, name, email, password_hash, password_salt, goal, created_at, updated_at)
     VALUES (?, 'Secondary Local User', ?, 'hash', 'salt', 'Força', ?, ?)`,
    [secondaryUserId, `${secondaryUserId}@ironpulse.local`, ts, ts]
  );
  await deviceA.runAsync(
    `INSERT INTO nutrition_profiles (id, user_id, sync_status, created_at, updated_at)
     VALUES (?, ?, 'pending', ?, ?)`,
    [`np-${secondaryUserId}`, secondaryUserId, ts, ts]
  );

  await deviceA.runAsync(
    `INSERT INTO users (id, name, email, password_hash, password_salt, goal, created_at, updated_at)
     VALUES (?, 'E2E Tester', ?, 'hash', 'salt', 'Hipertrofia', ?, ?)`,
    [testUserId, `${testUserId}@ironpulse.local`, ts, ts]
  );
  await deviceA.runAsync(
    `INSERT INTO meal_logs (
      id, user_id, logged_date, logged_at, meal_slot, title, source,
      total_kcal, total_protein_g, total_carbs_g, total_fat_g,
      sync_status, created_at, updated_at
    ) VALUES (?, ?, '2026-12-22', ?, 'almoco', 'Frango + Arroz E2E', 'manual', 520, 48, 56, 8, 'pending', ?, ?)`,
    [testMealId, testUserId, ts, ts, ts]
  );
  await deviceA.runAsync(
    `INSERT INTO meal_items (
      id, meal_log_id, food_ref_type, food_ref_id, food_name, grams, serving_label,
      kcal, protein_g, carbs_g, fat_g, sort_order, sync_status, created_at, updated_at
    ) VALUES (?, ?, 'taco', 'taco-frango-peito-grelhado', 'Peito de frango grelhado', 150, '150g', 239, 48, 0, 3.75, 0, 'pending', ?, ?)`,
    [testItemId, testMealId, ts, ts]
  );
  await deviceA.runAsync(
    `INSERT INTO daily_habit_logs (
      id, user_id, log_date, water_ml, creatine_taken, sync_status, created_at, updated_at
    ) VALUES (?, ?, '2026-12-22', 2500, 1, 'pending', ?, ?)`,
    [testHabitId, testUserId, ts, ts]
  );

  // Insert 45 body measurements (> PUSH_BATCH_SIZE=40) to test multi-batch PostgreSQL upserts
  for (let i = 0; i < 45; i += 1) {
    await deviceA.runAsync(
      `INSERT INTO body_measurements (
        id, user_id, measured_at, weight_kg, notes, sync_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'Batch E2E', 'pending', ?, ?)`,
      [`e2e-bm-${Date.now()}-${i}`, testUserId, `2026-11-${String((i % 28) + 1).padStart(2, '0')}`, 78 + i * 0.05, ts, ts]
    );
  }

  // Offline check: unreachable host must NOT crash and must keep rows pending locally
  resetRemoteSchemaCache();
  const offlineRes = await syncWithNeon(
    deviceA,
    testUserId,
    'postgresql://invalid:invalid@127.0.0.1:1/offline_test'
  );
  assert.ok(
    offlineRes.status === 'offline' || offlineRes.status === 'error',
    `Expected offline fallback status, got ${offlineRes.status}`
  );
  assert.equal(await countPendingSyncRows(deviceA), 49);

  // 3. Reconnect to live Neon Postgres: push Device A -> Neon
  resetRemoteSchemaCache();
  const pushRes = await syncWithNeon(deviceA, testUserId, dbUrl);
  assert.equal(pushRes.status, 'synced', `Push failed: ${pushRes.error}`);
  assert.ok(pushRes.pushedRows >= 4);
  assert.equal(pushRes.pendingRemaining, 0);

  // 4. Verify data landed in live Neon Postgres
  const remoteMeals = await pg.query<{ id: string; title: string; total_protein_g: number }>(
    `SELECT id, title, total_protein_g FROM meal_logs WHERE id = $1`,
    [testMealId]
  );
  assert.equal(remoteMeals.length, 1);
  assert.equal(remoteMeals[0]?.title, 'Frango + Arroz E2E');
  assert.equal(Number(remoteMeals[0]?.total_protein_g), 48);

  // 5. Simulate Device B fresh SQLite pulling from Neon Postgres
  const deviceB = await createFreshLocalSqlite(SQL);
  const pullRes = await syncWithNeon(deviceB, testUserId, dbUrl);
  assert.equal(pullRes.status, 'synced', `Pull failed: ${pullRes.error}`);
  assert.ok(pullRes.pulledRows >= 4);

  const deviceBMeal = await deviceB.getFirstAsync<{ title: string; total_kcal: number }>(
    `SELECT title, total_kcal FROM meal_logs WHERE id = ?`,
    [testMealId]
  );
  assert.equal(deviceBMeal?.title, 'Frango + Arroz E2E');
  assert.equal(deviceBMeal?.total_kcal, 520);

  const deviceBHabit = await deviceB.getFirstAsync<{ water_ml: number; creatine_taken: number }>(
    `SELECT water_ml, creatine_taken FROM daily_habit_logs WHERE id = ?`,
    [testHabitId]
  );
  assert.equal(deviceBHabit?.water_ml, 2500);
  assert.equal(deviceBHabit?.creatine_taken, 1);

  // 6. Clean up synthetic E2E test rows from Neon Postgres
  await pg.query(`DELETE FROM body_measurements WHERE user_id = $1`, [testUserId]);
  await pg.query(`DELETE FROM users WHERE id IN ($1, $2)`, [testUserId, secondaryUserId]);

  console.log('NEON_E2E_SYNC_PASSED', {
    postgresTablesProvisioned: tableNames.length,
    offlineFallbackStatus: offlineRes.status,
    pushedRows: pushRes.pushedRows,
    pulledRowsToSecondDevice: pullRes.pulledRows,
    verifiedAndCleanedUp: true,
  });
}

main().catch((err) => {
  console.error('NEON_E2E_SYNC_FAILED:', err);
  process.exit(1);
});
