// Login endpoint — validates credentials + returns a session token.
import { SessionStore } from "../auth/session.js";
import { verifyPassword } from "../auth/password.js";

const sessions = new SessionStore();

// Demo only — production would query the DB.
const USERS = new Map([
  ["alice@example.com", { id: "u1", passwordHash: "demo:demo" }],
  ["bob@example.com",   { id: "u2", passwordHash: "demo:demo" }],
]);

export async function handleLogin(email: string, password: string) {
  const user = USERS.get(email);
  if (!user) return { ok: false, error: "no_such_user" };

  if (!verifyPassword(password, user.passwordHash)) {
    return { ok: false, error: "bad_password" };
  }

  const token = sessions.create(user.id);
  return { ok: true, token };
}
