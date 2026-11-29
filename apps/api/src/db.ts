import pg from 'pg';
import type { Config } from './config.js';

/** Konteks sesi yang dipasang ke transaksi (dibaca trigger/RLS di DB: fn_actor, fn_ctx_*). */
export interface KonteksDb {
  userId: string;
  role: 'admin' | 'staff';
  employeeId: string | null;
}

export type Db = pg.Pool;

export function buatPool(c: Config): Db {
  const pool = new pg.Pool({
    host: c.PG_HOST,
    port: c.PG_PORT,
    database: c.PG_DATABASE,
    user: c.PG_USER,
    password: c.PG_PASSWORD,
    max: c.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'mon-api',
  });
  return pool;
}

/**
 * Satu transaksi dengan konteks sesi (T-009): SET LOCAL app.user_id / app.role / app.employee_id lewat
 * set_config(..., true) — berlaku hanya sampai COMMIT/ROLLBACK, tidak bocor ke pemakai koneksi berikutnya.
 * Setiap tulis WAJIB lewat sini (fn_audit menolak tulis mon_app tanpa app.user_id — VR001).
 */
export async function denganTx<T>(
  db: Db,
  ktx: KonteksDb | null,
  fn: (c: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    if (ktx) {
      await c.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true), set_config('app.employee_id', $3, true)`,
        [ktx.userId, ktx.role, ktx.employeeId ?? ''],
      );
    }
    const hasil = await fn(c);
    await c.query('COMMIT');
    return hasil;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}
