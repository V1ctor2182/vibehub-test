// Input validators — return null if valid, error string if not.
export function validateEmail(email: string): string | null {
  if (!email || typeof email !== "string") return "email_required";
  if (email.length > 254) return "email_too_long";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "email_invalid";
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return "password_required";
  if (password.length < 8) return "password_too_short";
  if (password.length > 200) return "password_too_long";
  return null;
}
