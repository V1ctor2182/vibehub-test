// Session manager — opaque tokens stored in memory for the demo.
// In production we'd use Redis with a TTL.
export class SessionStore {
  private sessions = new Map<string, { userId: string; expiresAt: number }>();

  create(userId: string, ttlMs = 3600_000): string {
    const token = crypto.randomUUID();
    this.sessions.set(token, { userId, expiresAt: Date.now() + ttlMs });
    return token;
  }

  verify(token: string): string | null {
    const entry = this.sessions.get(token);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.sessions.delete(token);
      return null;
    }
    return entry.userId;
  }

  revoke(token: string): boolean {
    return this.sessions.delete(token);
  }
}
