// User profile endpoints. Simple in-memory store for now.
export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

const store = new Map<string, User>();

export function createUser(email: string, displayName: string): User {
  const id = crypto.randomUUID();
  const user: User = {
    id,
    email,
    displayName,
    createdAt: new Date().toISOString(),
  };
  store.set(id, user);
  return user;
}

export function getUser(id: string): User | null {
  return store.get(id) ?? null;
}

export function listUsers(): User[] {
  return Array.from(store.values());
}
