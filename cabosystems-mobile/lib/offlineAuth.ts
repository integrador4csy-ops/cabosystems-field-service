import type { Session, User } from '@supabase/supabase-js';
import type { Profile } from '@/types/database';

const SECRET_KEY = 'csy_offline_auth_secret_v1';
const SESSION_KEY = 'csy_offline_auth_session_v1';

export interface OfflineAuthSecret {
  userId: string;
  email: string;
  refreshToken: string;
  passwordSalt?: string;
  passwordDigest?: string;
  explicitSignOut: boolean;
  updatedAt: string;
}

export interface OfflineAuthPayload {
  userId: string;
  accessToken: string;
  expiresAt?: number;
  user: User;
  profile: Profile;
}

export interface OfflineAuthSnapshot {
  secret: OfflineAuthSecret;
  payload: OfflineAuthPayload;
}

export interface OfflineAuthAdapters {
  readSecret(): Promise<string | null>;
  writeSecret(value: string): Promise<void>;
  deleteSecret(): Promise<void>;
  readPayload(): Promise<string | null>;
  writePayload(value: string): Promise<void>;
  deletePayload(): Promise<void>;
  sha256(value: string): Promise<string>;
  randomSalt(): string;
}

function defaultAdapters(): OfflineAuthAdapters {
  const { Platform } = require('react-native');
  const Crypto = require('expo-crypto');

  if (Platform.OS === 'web') {
    const get = (key: string) =>
      typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    const set = (key: string, value: string) => {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    };
    const del = (key: string) => {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    };
    return {
      readSecret: async () => get(SECRET_KEY),
      writeSecret: async (value) => set(SECRET_KEY, value),
      deleteSecret: async () => del(SECRET_KEY),
      readPayload: async () => get(SESSION_KEY),
      writePayload: async (value) => set(SESSION_KEY, value),
      deletePayload: async () => del(SESSION_KEY),
      sha256: (value) =>
        Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
      randomSalt: () => Crypto.randomUUID(),
    };
  }

  const SecureStore = require('expo-secure-store');
  const FileSystem = require('expo-file-system/legacy');
  const payloadUri = () => {
    const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
    return dir ? `${dir}${SESSION_KEY}.json` : null;
  };

  return {
    readSecret: () => SecureStore.getItemAsync(SECRET_KEY),
    writeSecret: (value) => SecureStore.setItemAsync(SECRET_KEY, value),
    deleteSecret: () => SecureStore.deleteItemAsync(SECRET_KEY),
    readPayload: async () => {
      const uri = payloadUri();
      if (!uri) return null;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) return null;
      return FileSystem.readAsStringAsync(uri);
    },
    writePayload: async (value) => {
      const uri = payloadUri();
      if (uri) await FileSystem.writeAsStringAsync(uri, value);
    },
    deletePayload: async () => {
      const uri = payloadUri();
      if (uri) await FileSystem.deleteAsync(uri, { idempotent: true });
    },
    sha256: (value) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    randomSalt: () => Crypto.randomUUID(),
  };
}

export function isOfflineNetworkError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string; status?: number; code?: string };
  if (err.name === 'AuthRetryableFetchError') return true;
  if (err.status === 0) return true;
  const msg = String(err.message || error || '').toLowerCase();
  if (
    msg.includes('invalid login credentials') ||
    msg.includes('invalid_credentials') ||
    msg.includes('invalid_grant') ||
    msg.includes('email not confirmed') ||
    msg.includes('suspendid')
  ) {
    return false;
  }
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('internet') ||
    msg.includes('offline')
  );
}

export function buildOfflineSession(snapshot: OfflineAuthSnapshot): Session {
  return {
    access_token: snapshot.payload.accessToken,
    refresh_token: snapshot.secret.refreshToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: snapshot.payload.expiresAt,
    user: snapshot.payload.user,
  };
}

export function createOfflineAuthManager(adapters: OfflineAuthAdapters) {
  const hashPassword = (salt: string, email: string, password: string) =>
    adapters.sha256(`${salt}:${email.trim().toLowerCase()}:${password}`);

  async function readRawSecret(): Promise<OfflineAuthSecret | null> {
    try {
      const raw = await adapters.readSecret();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<OfflineAuthSecret>;
      if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.email !== 'string') {
        return null;
      }
      return {
        userId: parsed.userId,
        email: parsed.email.trim().toLowerCase(),
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : '',
        passwordSalt: typeof parsed.passwordSalt === 'string' ? parsed.passwordSalt : undefined,
        passwordDigest: typeof parsed.passwordDigest === 'string' ? parsed.passwordDigest : undefined,
        explicitSignOut: parsed.explicitSignOut === true,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    } catch {
      return null;
    }
  }

  async function readRawPayload(): Promise<OfflineAuthPayload | null> {
    try {
      const raw = await adapters.readPayload();
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<OfflineAuthPayload>;
      if (
        !parsed ||
        typeof parsed.userId !== 'string' ||
        !parsed.user ||
        !parsed.profile ||
        parsed.profile.id !== parsed.userId ||
        parsed.profile.activo === false
      ) {
        return null;
      }
      return {
        userId: parsed.userId,
        accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
        expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : undefined,
        user: parsed.user,
        profile: parsed.profile,
      };
    } catch {
      return null;
    }
  }

  async function readSnapshot(): Promise<OfflineAuthSnapshot | null> {
    const [secret, payload] = await Promise.all([readRawSecret(), readRawPayload()]);
    if (!secret || !payload || secret.userId !== payload.userId) return null;
    if (payload.profile.activo === false) return null;
    return { secret, payload };
  }

  async function clear(): Promise<void> {
    await Promise.allSettled([adapters.deleteSecret(), adapters.deletePayload()]);
  }

  async function save(input: {
    session: Session;
    profile: Profile;
    password?: string | null;
  }): Promise<void> {
    const { session, profile, password } = input;
    if (!session?.user?.id || !profile?.id || profile.id !== session.user.id || profile.activo === false) {
      await clear();
      return;
    }

    const email = (
      session.user.email ||
      (profile as Profile & { email?: string | null }).email ||
      ''
    )
      .trim()
      .toLowerCase();
    if (!email) return;

    const existing = await readRawSecret();
    const sameUser = existing && existing.userId === session.user.id;

    let passwordSalt = sameUser ? existing.passwordSalt : undefined;
    let passwordDigest = sameUser ? existing.passwordDigest : undefined;

    if (typeof password === 'string' && password.length > 0) {
      passwordSalt = adapters.randomSalt();
      passwordDigest = await hashPassword(passwordSalt, email, password);
    }

    const nextSecret: OfflineAuthSecret = {
      userId: session.user.id,
      email,
      refreshToken: session.refresh_token || (sameUser ? existing.refreshToken : ''),
      passwordSalt,
      passwordDigest,
      explicitSignOut: false,
      updatedAt: new Date().toISOString(),
    };

    const nextPayload: OfflineAuthPayload = {
      userId: session.user.id,
      accessToken: session.access_token || '',
      expiresAt: session.expires_at,
      user: session.user,
      profile,
    };

    await Promise.all([
      adapters.writeSecret(JSON.stringify(nextSecret)),
      adapters.writePayload(JSON.stringify(nextPayload)),
    ]);
  }

  async function markExplicitSignOut(): Promise<void> {
    const existing = await readRawSecret();
    if (!existing) return;
    await adapters.writeSecret(
      JSON.stringify({
        ...existing,
        explicitSignOut: true,
        updatedAt: new Date().toISOString(),
      })
    );
  }

  async function clearExplicitSignOut(): Promise<void> {
    const existing = await readRawSecret();
    if (!existing || !existing.explicitSignOut) return;
    await adapters.writeSecret(
      JSON.stringify({
        ...existing,
        explicitSignOut: false,
        updatedAt: new Date().toISOString(),
      })
    );
  }

  async function restoreStartup(): Promise<{ session: Session; profile: Profile } | null> {
    const snapshot = await readSnapshot();
    if (!snapshot || snapshot.secret.explicitSignOut) return null;
    return {
      session: buildOfflineSession(snapshot),
      profile: snapshot.payload.profile,
    };
  }

  async function verifyPassword(
    email: string,
    password: string,
    legacyStoredPassword?: string | null
  ): Promise<{ session: Session; profile: Profile } | null> {
    const cleanEmail = email.trim().toLowerCase();
    const snapshot = await readSnapshot();
    if (!snapshot || snapshot.secret.email !== cleanEmail) return null;

    let matched = false;
    if (snapshot.secret.passwordSalt && snapshot.secret.passwordDigest) {
      const candidate = await hashPassword(snapshot.secret.passwordSalt, cleanEmail, password);
      matched = candidate === snapshot.secret.passwordDigest;
      if (!matched && password !== password.trim()) {
        const trimmedCandidate = await hashPassword(
          snapshot.secret.passwordSalt,
          cleanEmail,
          password.trim()
        );
        matched = trimmedCandidate === snapshot.secret.passwordDigest;
      }
    } else if (legacyStoredPassword) {
      matched =
        password === legacyStoredPassword ||
        (password !== password.trim() && password.trim() === legacyStoredPassword);
    }

    if (!matched) return null;
    await clearExplicitSignOut();
    return {
      session: buildOfflineSession(snapshot),
      profile: snapshot.payload.profile,
    };
  }

  async function unlockByEmail(email: string): Promise<{ session: Session; profile: Profile } | null> {
    const cleanEmail = email.trim().toLowerCase();
    const snapshot = await readSnapshot();
    if (!snapshot || snapshot.secret.email !== cleanEmail) return null;
    await clearExplicitSignOut();
    return {
      session: buildOfflineSession(snapshot),
      profile: snapshot.payload.profile,
    };
  }

  async function readRefreshToken(expectedUserId?: string): Promise<string | null> {
    const secret = await readRawSecret();
    if (!secret || !secret.refreshToken) return null;
    if (expectedUserId && secret.userId !== expectedUserId) return null;
    return secret.refreshToken;
  }

  return {
    readSnapshot,
    save,
    clear,
    markExplicitSignOut,
    restoreStartup,
    verifyPassword,
    unlockByEmail,
    readRefreshToken,
  };
}

let defaultManager: ReturnType<typeof createOfflineAuthManager> | undefined;
function getManager() {
  if (!defaultManager) {
    defaultManager = createOfflineAuthManager(defaultAdapters());
  }
  return defaultManager;
}

export const saveOfflineAuthSnapshot = (input: {
  session: Session;
  profile: Profile;
  password?: string | null;
}) => getManager().save(input);

export const clearOfflineAuthSnapshot = () => getManager().clear();
export const markOfflineExplicitSignOut = () => getManager().markExplicitSignOut();
export const readRestorableOfflineStartup = () => getManager().restoreStartup();
export const verifyOfflinePasswordLogin = (
  email: string,
  password: string,
  legacyStoredPassword?: string | null
) => getManager().verifyPassword(email, password, legacyStoredPassword);
export const unlockOfflineWithEmail = (email: string) => getManager().unlockByEmail(email);
export const readOfflineRefreshToken = (expectedUserId?: string) =>
  getManager().readRefreshToken(expectedUserId);
