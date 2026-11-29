/** Logger terstruktur: satu baris JSON per kejadian ke stdout/stderr (ditampung journald). */
type Tingkat = 'debug' | 'info' | 'warn' | 'error';
const URUT: Record<Tingkat, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let ambang: Tingkat = 'info';
export function setLevel(t: Tingkat): void {
  ambang = t;
}

function tulis(t: Tingkat, pesan: string, data?: Record<string, unknown>): void {
  if (URUT[t] < URUT[ambang]) return;
  const baris = JSON.stringify({ t: new Date().toISOString(), lvl: t, msg: pesan, ...data });
  (t === 'error' || t === 'warn' ? process.stderr : process.stdout).write(`${baris}\n`);
}

export const log = {
  debug: (m: string, d?: Record<string, unknown>) => tulis('debug', m, d),
  info: (m: string, d?: Record<string, unknown>) => tulis('info', m, d),
  warn: (m: string, d?: Record<string, unknown>) => tulis('warn', m, d),
  error: (m: string, d?: Record<string, unknown>) => tulis('error', m, d),
};
