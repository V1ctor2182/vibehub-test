// Smoke tests for the auth module.
import { SessionStore } from "../src/auth/session.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

const store = new SessionStore();
const t = store.create("u1");
console.assert(store.verify(t) === "u1", "token should verify");
store.revoke(t);
console.assert(store.verify(t) === null, "revoked token should not verify");

const h = hashPassword("hunter2");
console.assert(verifyPassword("hunter2", h), "correct password should verify");
console.assert(!verifyPassword("nope", h), "wrong password should not verify");

console.log("auth tests passed");
