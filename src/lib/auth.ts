import { hash, type Dataset } from './data';

export type Role = 'admin' | 'analyst';

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  passwordHash: string;
  createdAt: string;
}

export interface RegistryUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  lastActive: string;
  datasets: Dataset[];
  activeId: string;
}

const USERS_KEY = 'proxicore-users-v1';
const SESSION_KEY = 'proxicore-session-v1';
const REGISTRY_KEY = 'proxicore-registry-v1';

const DEMO: Array<Omit<User, 'id' | 'createdAt' | 'passwordHash'> & { password: string }> = [
  { username: 'admin', displayName: 'Operations admin', role: 'admin', password: 'admin123' },
  { username: 'field', displayName: 'Field analyst', role: 'analyst', password: 'field123' },
];

function credentialHash(username: string, password: string): string {
  return hash(`proxicore:${username.toLowerCase()}:${password}`);
}

export function listUsers(): User[] {
  try {
    const stored = JSON.parse(localStorage.getItem(USERS_KEY) || '[]') as User[];
    if (Array.isArray(stored) && stored.length) return stored;
  } catch { /* Seed demo accounts when storage is empty. */ }
  const seeded = DEMO.map((account) => ({
    id: hash(account.username),
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    passwordHash: credentialHash(account.username, account.password),
    createdAt: new Date().toISOString(),
  }));
  localStorage.setItem(USERS_KEY, JSON.stringify(seeded));
  return seeded;
}

export function registerUser(username: string, password: string, displayName: string): User {
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,24}$/.test(clean)) throw new Error('Usernames need 3-24 letters, numbers, dots, or dashes.');
  if (password.length < 6) throw new Error('Use a password with at least 6 characters.');
  const users = listUsers();
  if (users.some((user) => user.username === clean)) throw new Error('That username is already in use.');
  const user: User = {
    id: hash(`${clean}:${Date.now()}`),
    username: clean,
    displayName: displayName.trim() || clean,
    role: 'analyst',
    passwordHash: credentialHash(clean, password),
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(USERS_KEY, JSON.stringify([...users, user]));
  return user;
}

export function login(username: string, password: string): User {
  const users = listUsers();
  const user = users.find((entry) => entry.username === username.trim().toLowerCase());
  if (!user || user.passwordHash !== credentialHash(user.username, password)) throw new Error('Check your username and password and try again.');
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: user.id, at: Date.now() }));
  return user;
}

export function currentUser(): User | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!session?.id) return null;
    return listUsers().find((user) => user.id === session.id) || null;
  } catch { return null; }
}

export function logout() {
  sessionStorage.removeItem(SESSION_KEY);
}

export function workspaceKey(userId: string) { return `proxicore-workspace-${userId}`; }
export function settingsKey(userId: string) { return `proxicore-settings-${userId}`; }

export function publishRegistry(user: User, datasets: Dataset[], activeId: string) {
  try {
    const registry = readRegistry();
    registry[user.id] = {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      lastActive: new Date().toISOString(),
      datasets,
      activeId,
    };
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(registry));
  } catch { /* Admin visibility is best-effort when storage is full. */ }
}

export function readRegistry(): Record<string, RegistryUser> {
  try {
    const stored = JSON.parse(localStorage.getItem(REGISTRY_KEY) || '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch { return {}; }
}

export function registryList(): RegistryUser[] {
  return Object.values(readRegistry()).sort((a, b) => b.lastActive.localeCompare(a.lastActive));
}
