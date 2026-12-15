// Tiny structured logger. Production should use pino/winston instead.
export const log = {
  info: (msg: string, ctx?: Record<string, unknown>) =>
    console.log(JSON.stringify({ level: "info", msg, ...ctx, ts: new Date().toISOString() })),
  warn: (msg: string, ctx?: Record<string, unknown>) =>
    console.warn(JSON.stringify({ level: "warn", msg, ...ctx, ts: new Date().toISOString() })),
  error: (msg: string, err: unknown, ctx?: Record<string, unknown>) =>
    console.error(JSON.stringify({
      level: "error", msg,
      error: err instanceof Error ? err.message : String(err),
      ...ctx, ts: new Date().toISOString(),
    })),
  fatal: (msg: string, err: unknown, ctx?: Record<string, unknown>) => {
    console.error(JSON.stringify({
      level: "error", msg,
      error: err instanceof Error ? err.message : String(err),
      ...ctx, ts: new Date().toISOString(),
    }));
    process.exit(1);
  },
};
