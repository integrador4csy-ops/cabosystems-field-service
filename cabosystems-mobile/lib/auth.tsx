import { translateCurrent } from './localization';
import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Linking, Alert, Platform, AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system/legacy';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { setFieldSyncSessionPreparer } from './fieldSync';
import { getStoredPassword } from './biometrics';
import {
  clearOfflineAuthSnapshot,
  isOfflineNetworkError,
  markOfflineExplicitSignOut,
  readOfflineRefreshToken,
  readRestorableOfflineStartup,
  saveOfflineAuthSnapshot,
  unlockOfflineWithEmail,
  verifyOfflinePasswordLogin,
} from './offlineAuth';
import type { Profile } from '@/types/database';

const PROFILE_CACHE_KEY = 'csy_cached_profile_v1';

function getProfileCacheUri(): string | null {
  const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  return dir ? `${dir}${PROFILE_CACHE_KEY}.json` : null;
}

export async function readCachedProfile(userId: string): Promise<Profile | null> {
  if (!userId) return null;
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(PROFILE_CACHE_KEY);
      }
    } else {
      const uri = getProfileCacheUri();
      if (!uri) return null;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) return null;
      raw = await FileSystem.readAsStringAsync(uri);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.id === userId && parsed.activo !== false) {
      return parsed as Profile;
    }
  } catch {
    // Ignore corrupt or missing local profile cache
  }
  return null;
}

export async function writeCachedProfile(profile: Profile): Promise<void> {
  try {
    const serialized = JSON.stringify(profile);
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PROFILE_CACHE_KEY, serialized);
      }
    } else {
      const uri = getProfileCacheUri();
      if (uri) {
        await FileSystem.writeAsStringAsync(uri, serialized);
      }
    }
  } catch {
    // Non-critical cache write failure
  }
}

export async function clearCachedProfile(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(PROFILE_CACHE_KEY);
      }
    } else {
      const uri = getProfileCacheUri();
      if (uri) {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      }
    }
  } catch {
    // Non-critical cleanup failure
  }
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isOfflineSession: boolean;
  authError: string | null;
  clearAuthError: () => void;
  refreshProfile: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInOfflineWithBiometrics: (email: string) => Promise<{ error: Error | null }>;
  signUpWithInvitation: (
    token: string,
    email: string,
    password: string,
    nombre: string,
    avatarUrl: string | null,
    fechaNacimiento?: string | null
  ) => Promise<{ error: Error | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  isApproved: boolean;
}

export function formatAuthError(error: any): string {
  if (!error) return 'Ocurrió un error inesperado.';
  const msg = typeof error === 'string' ? error : (error.message || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('invalid credential')
  ) {
    return 'Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Tu correo electrónico aún no ha sido confirmado.';
  }
  if (lower.includes('user not found') || lower.includes('no user')) {
    return 'No se encontró ningún usuario registrado con este correo.';
  }
  if (lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'Ya existe una cuenta registrada con este correo electrónico.';
  }
  if (lower.includes('rate limit') || lower.includes('over email rate limit') || lower.includes('too many requests')) {
    return 'Demasiados intentos. Por favor espera unos minutos antes de volver a intentar.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('timeout')) {
    return 'Error de conexión. Verifica tu acceso a internet e inténtalo de nuevo.';
  }
  if (lower.includes('token') && (lower.includes('expired') || lower.includes('invalid'))) {
    return 'El código de seguridad o enlace de invitación ha expirado o no es válido.';
  }
  if (lower.includes('desactivad') || lower.includes('inactiv') || lower.includes('suspendid')) {
    return 'Tu cuenta se encuentra suspendida. Por favor, ponte en contacto con el administrador.';
  }

  return msg;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  loading: true,
  isOfflineSession: false,
  authError: null,
  clearAuthError: () => {},
  refreshProfile: async () => {},
  signInWithEmail: async () => ({ error: null }),
  signInOfflineWithBiometrics: async () => ({ error: null }),
  signUpWithInvitation: async () => ({ error: null }),
  sendPasswordReset: async () => ({ error: null }),
  updatePassword: async () => ({ error: null }),
  signOut: async () => {},
  isApproved: true,
});

async function handleDeepLink(url: string) {
  try {
    const hashIndex = url.indexOf('#');
    if (hashIndex === -1) {
      const queryIndex = url.indexOf('?');
      if (queryIndex !== -1) {
        const query = url.substring(queryIndex + 1);
        const params = new URLSearchParams(query);
        const code = params.get('code');
        if (code) {
          const { error, data } = await supabase.auth.exchangeCodeForSession(code);
          if (error) console.error('Code exchange error:', error);
          else console.log('Session established with query code:', data.user?.email);
          return;
        }
      }
      return;
    }

    // Si la URL es de tipo invitación o registro, no intentar setSession con JWTs de invitación
    if (url.includes('register') || url.includes('type=invite') || url.includes('token=')) {
      return;
    }

    const hash = url.substring(hashIndex + 1);
    const params = new URLSearchParams(hash);

    const code = params.get('code');
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const errorDescription = params.get('error_description');

    if (errorDescription) {
      console.warn('Auth deep link status:', errorDescription);
      Alert.alert(
        translateCurrent("Enlace Expirado o Revocado"),
        translateCurrent("Este enlace de invitación ya no es válido porque fue revocado o ya se utilizó. Si solicitaste un nuevo reenvío, asegúrate de abrir el correo más reciente en tu bandeja de entrada.")
      );
      return;
    }

    if (code) {
      const { error, data } = await supabase.auth.exchangeCodeForSession(code);
      if (error) console.error('Code exchange error:', error);
      else console.log('Session established, user:', data.user?.email);
      return;
    }

    if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) console.error('Session error:', error);
    }
  } catch (e) {
    console.error('handleDeepLink error:', e);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const activeUserIdRef = useRef<string | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const profileRef = useRef<Profile | null>(null);
  const isOfflineSessionRef = useRef(false);
  const explicitSignOutRef = useRef(false);
  const pendingPasswordRef = useRef<string | null>(null);
  const reconcilePromiseRef = useRef<Promise<void> | null>(null);
  const inFlightProfileRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  const clearAuthError = () => setAuthError(null);

  const applyOfflineSession = (restored: { session: Session; profile: Profile }) => {
    explicitSignOutRef.current = false;
    activeUserIdRef.current = restored.session.user.id;
    sessionRef.current = restored.session;
    profileRef.current = restored.profile;
    isOfflineSessionRef.current = true;
    setSession(restored.session);
    setProfile(restored.profile);
    setIsOfflineSession(true);
    setLoading(false);
    void writeCachedProfile(restored.profile);
  };

  async function hydrateSessionUser(user: User, activeSession?: Session | null) {
    activeUserIdRef.current = user.id;
    const effectiveSession = activeSession ?? sessionRef.current;

    // Si ya tenemos el perfil de este usuario en memoria, revalidamos en segundo plano
    if (profileRef.current?.id === user.id) {
      setLoading(false);
      if (effectiveSession && effectiveSession.user.id === user.id && !isOfflineSessionRef.current) {
        const pwd = pendingPasswordRef.current;
        pendingPasswordRef.current = null;
        void saveOfflineAuthSnapshot({ session: effectiveSession, profile: profileRef.current, password: pwd });
      }
      void fetchProfile(user, 2);
      return;
    }

    // Lectura instantánea desde caché local (~2-5 ms) para evitar bloquear el arranque esperando la red
    const cached = await readCachedProfile(user.id);
    if (!mountedRef.current || activeUserIdRef.current !== user.id) return;

    if (cached) {
      profileRef.current = cached;
      setProfile(cached);
      setLoading(false);
      if (effectiveSession && effectiveSession.user.id === user.id && !isOfflineSessionRef.current) {
        const pwd = pendingPasswordRef.current;
        pendingPasswordRef.current = null;
        void saveOfflineAuthSnapshot({ session: effectiveSession, profile: cached, password: pwd });
      }
      // Revalidar perfil, rol y estatus activo en segundo plano
      void fetchProfile(user, 2);
      return;
    }

    // Primer inicio de sesión sin caché local: esperar perfil desde red
    await fetchProfile(user, 3);
  }

  const reconcileOfflineSession = async (expectedUserId?: string) => {
    if (reconcilePromiseRef.current) return reconcilePromiseRef.current;
    const targetId = expectedUserId || activeUserIdRef.current;
    if (!targetId) return;

    const run = (async () => {
      try {
        const net = await NetInfo.fetch().catch(() => null);
        if (net?.isConnected === false || net?.isInternetReachable === false) return;

        const { data: current } = await supabase.auth.getSession();
        if (current.session?.user?.id === targetId) {
          sessionRef.current = current.session;
          isOfflineSessionRef.current = false;
          if (mountedRef.current) {
            setSession(current.session);
            setIsOfflineSession(false);
          }
          if (profileRef.current && profileRef.current.id === targetId) {
            const pwd = pendingPasswordRef.current;
            pendingPasswordRef.current = null;
            void saveOfflineAuthSnapshot({
              session: current.session,
              profile: profileRef.current,
              password: pwd,
            });
          }
          return;
        }

        const storedRefresh =
          (await readOfflineRefreshToken(targetId)) ||
          (sessionRef.current?.user.id === targetId ? sessionRef.current.refresh_token : null);
        if (!storedRefresh) return;

        const { data, error } = await supabase.auth.refreshSession({
          refresh_token: storedRefresh,
        });

        if (data?.session && data.session.user.id === targetId) {
          sessionRef.current = data.session;
          isOfflineSessionRef.current = false;
          if (mountedRef.current) {
            setSession(data.session);
            setIsOfflineSession(false);
          }
          await hydrateSessionUser(data.session.user, data.session);
          return;
        }

        if (error && !isOfflineNetworkError(error)) {
          await clearOfflineAuthSnapshot();
          void clearCachedProfile();
          activeUserIdRef.current = null;
          sessionRef.current = null;
          profileRef.current = null;
          isOfflineSessionRef.current = false;
          if (mountedRef.current) {
            setSession(null);
            setProfile(null);
            setIsOfflineSession(false);
            setAuthError('Tu sesión expiró. Inicia sesión nuevamente con internet para sincronizar.');
          }
        }
      } catch (err) {
        if (!isOfflineNetworkError(err)) {
          console.warn('Offline session reconciliation failed:', err);
        }
      }
    })();

    reconcilePromiseRef.current = run;
    try {
      await run;
    } finally {
      if (reconcilePromiseRef.current === run) reconcilePromiseRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    setFieldSyncSessionPreparer((owner) => reconcileOfflineSession(owner));

    const sub = Linking.addEventListener('url', ({ url }) => {
      if (mountedRef.current) handleDeepLink(url);
    });

    Linking.getInitialURL().then((url) => {
      if (mountedRef.current && url) handleDeepLink(url);
    });

    let startupFallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let startupResolved = false;

    void (async () => {
      const [net, restorable] = await Promise.all([
        NetInfo.fetch().catch(() => null),
        readRestorableOfflineStartup(),
      ]);
      if (!mountedRef.current) return;

      const offlineNow = net?.isConnected === false || net?.isInternetReachable === false;
      if (offlineNow) {
        startupResolved = true;
        if (restorable && !explicitSignOutRef.current) {
          applyOfflineSession(restorable);
        } else {
          activeUserIdRef.current = null;
          sessionRef.current = null;
          profileRef.current = null;
          isOfflineSessionRef.current = false;
          setSession(null);
          setIsOfflineSession(false);
          setLoading(false);
        }
        return;
      }

      if (restorable && !explicitSignOutRef.current) {
        startupFallbackTimer = setTimeout(() => {
          if (!mountedRef.current || startupResolved || explicitSignOutRef.current) return;
          startupResolved = true;
          applyOfflineSession(restorable);
        }, 3500);
      }

      try {
        const { data: { session: liveSession }, error } = await supabase.auth.getSession();
        if (!mountedRef.current) return;
        if (startupFallbackTimer) {
          clearTimeout(startupFallbackTimer);
          startupFallbackTimer = undefined;
        }
        startupResolved = true;

        if (liveSession?.user) {
          explicitSignOutRef.current = false;
          isOfflineSessionRef.current = false;
          sessionRef.current = liveSession;
          setIsOfflineSession(false);
          setSession(liveSession);
          void hydrateSessionUser(liveSession.user, liveSession);
          return;
        }

        if (error && !isOfflineNetworkError(error)) {
          await clearOfflineAuthSnapshot();
          void clearCachedProfile();
        } else if (restorable && !explicitSignOutRef.current && isOfflineNetworkError(error)) {
          applyOfflineSession(restorable);
          return;
        }

        if (!isOfflineSessionRef.current) {
          activeUserIdRef.current = null;
          sessionRef.current = null;
          profileRef.current = null;
          setSession(null);
          setIsOfflineSession(false);
          setLoading(false);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (startupFallbackTimer) {
          clearTimeout(startupFallbackTimer);
          startupFallbackTimer = undefined;
        }
        startupResolved = true;
        if (restorable && !explicitSignOutRef.current && isOfflineNetworkError(err)) {
          applyOfflineSession(restorable);
        } else if (!isOfflineSessionRef.current) {
          setLoading(false);
        }
      }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mountedRef.current) return;
      if (nextSession?.user) {
        explicitSignOutRef.current = false;
        isOfflineSessionRef.current = false;
        sessionRef.current = nextSession;
        setIsOfflineSession(false);
        setSession(nextSession);
        void hydrateSessionUser(nextSession.user, nextSession);
        return;
      }

      if (event === 'SIGNED_OUT') {
        if (isOfflineSessionRef.current && !explicitSignOutRef.current) {
          return;
        }
        activeUserIdRef.current = null;
        sessionRef.current = null;
        profileRef.current = null;
        isOfflineSessionRef.current = false;
        setIsOfflineSession(false);
        setSession(null);
        setProfile(null);
        setLoading(false);
        void clearCachedProfile();
      }
    });

    let wasOffline = false;
    const netUnsub = NetInfo.addEventListener((state) => {
      if (!mountedRef.current) return;
      const nowOnline = state.isConnected === true && state.isInternetReachable !== false;
      if (nowOnline && (wasOffline || isOfflineSessionRef.current) && activeUserIdRef.current) {
        void reconcileOfflineSession(activeUserIdRef.current);
      }
      wasOffline = !nowOnline;
    });

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isOfflineSessionRef.current && activeUserIdRef.current) {
        void reconcileOfflineSession(activeUserIdRef.current);
      }
    });

    return () => {
      mountedRef.current = false;
      if (startupFallbackTimer) clearTimeout(startupFallbackTimer);
      setFieldSyncSessionPreparer(undefined);
      sub.remove();
      netUnsub();
      appSub.remove();
      subscription.unsubscribe();
    };
  }, []);

  // Suscripción Realtime a cambios en el perfil (fotos, nombres, roles, estatus)
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`profile-live-sync-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          if (payload.new && mountedRef.current) {
            const updated = payload.new as Profile;
            if (updated.activo === false) {
              activeUserIdRef.current = null;
              sessionRef.current = null;
              profileRef.current = null;
              isOfflineSessionRef.current = false;
              void clearOfflineAuthSnapshot();
              void clearCachedProfile();
              void supabase.auth.signOut({ scope: 'local' });
              setIsOfflineSession(false);
              setSession(null);
              setProfile(null);
              setAuthError('Tu cuenta se encuentra suspendida. Por favor, ponte en contacto con el administrador.');
            } else {
              profileRef.current = updated;
              setProfile(updated);
              void writeCachedProfile(updated);
              if (sessionRef.current?.user.id === updated.id) {
                void saveOfflineAuthSnapshot({ session: sessionRef.current, profile: updated });
              }
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  async function refreshProfile() {
    if (session?.user) {
      await fetchProfile(session.user, 1, true);
    }
  }

  async function fetchProfile(user: User, retries = 3, force = false) {
    if (!force && inFlightProfileRef.current?.userId === user.id) {
      return inFlightProfileRef.current.promise;
    }

    const run = (async () => {
      for (let i = 0; i < retries; i++) {
        if (!mountedRef.current || activeUserIdRef.current !== user.id) return;
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();

        if (data) {
          if (!mountedRef.current || activeUserIdRef.current !== user.id) return;

          // Si el usuario está inactivo o fue expulsado por el administrador
          if (data.activo === false) {
            activeUserIdRef.current = null;
            sessionRef.current = null;
            profileRef.current = null;
            isOfflineSessionRef.current = false;
            void clearOfflineAuthSnapshot();
            void clearCachedProfile();
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            setIsOfflineSession(false);
            setSession(null);
            setProfile(null);
            setLoading(false);
            setAuthError('Tu cuenta se encuentra suspendida. Por favor, ponte en contacto con el administrador.');
            return;
          }

          const freshProfile = data as Profile;
          profileRef.current = freshProfile;
          setProfile(freshProfile);
          setLoading(false);
          void writeCachedProfile(freshProfile);
          if (sessionRef.current?.user.id === user.id && !isOfflineSessionRef.current) {
            const pwd = pendingPasswordRef.current;
            pendingPasswordRef.current = null;
            void saveOfflineAuthSnapshot({
              session: sessionRef.current,
              profile: freshProfile,
              password: pwd,
            });
          }
          return;
        }

        if (error && isOfflineNetworkError(error)) {
          break;
        }

        if (i < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }

      if (!mountedRef.current || activeUserIdRef.current !== user.id) return;
      setLoading(false);
    })();

    inFlightProfileRef.current = { userId: user.id, promise: run };
    try {
      await run;
    } finally {
      if (inFlightProfileRef.current?.promise === run) {
        inFlightProfileRef.current = null;
      }
    }
  }

  async function attemptOfflinePasswordLogin(
    cleanEmail: string,
    password: string
  ): Promise<{ error: Error | null }> {
    const legacyPass = await getStoredPassword();
    const restored = await verifyOfflinePasswordLogin(cleanEmail, password, legacyPass);
    if (restored) {
      pendingPasswordRef.current = password;
      applyOfflineSession(restored);
      return { error: null };
    }
    const offlineMsg = 'Sin conexión a internet. Conéctate la primera vez o verifica tus credenciales.';
    setAuthError(offlineMsg);
    return { error: new Error(offlineMsg) };
  }

  async function signInOfflineWithBiometrics(email: string): Promise<{ error: Error | null }> {
    clearAuthError();
    const restored = await unlockOfflineWithEmail(email);
    if (restored) {
      applyOfflineSession(restored);
      return { error: null };
    }
    const offlineMsg = 'Sin conexión a internet. Inicia sesión con internet al menos una vez en este dispositivo.';
    setAuthError(offlineMsg);
    return { error: new Error(offlineMsg) };
  }

  // 1. Iniciar sesión con correo y contraseña
  async function signInWithEmail(email: string, password: string): Promise<{ error: Error | null }> {
    clearAuthError();
    const cleanEmail = email.trim().toLowerCase();
    try {
      const net = await NetInfo.fetch().catch(() => null);
      if (net?.isConnected === false || net?.isInternetReachable === false) {
        return await attemptOfflinePasswordLogin(cleanEmail, password);
      }

      let { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      // Si falló y la contraseña tenía espacios al inicio o final (común en teclados móviles)
      if (error && password !== password.trim()) {
        const retry = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: password.trim(),
        });
        if (!retry.error) {
          data = retry.data;
          error = null;
        }
      }

      if (error) {
        if (isOfflineNetworkError(error)) {
          return await attemptOfflinePasswordLogin(cleanEmail, password);
        }
        const formattedMsg = formatAuthError(error);
        setAuthError(formattedMsg);
        return { error: new Error(formattedMsg) };
      }

      pendingPasswordRef.current = password;
      explicitSignOutRef.current = false;

      if (data.user) {
        // Verificar estatus activo del perfil
        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (prof && prof.activo === false) {
          pendingPasswordRef.current = null;
          void clearOfflineAuthSnapshot();
          void clearCachedProfile();
          await supabase.auth.signOut({ scope: 'local' });
          const inactiveMsg = 'Tu cuenta se encuentra suspendida. Por favor, ponte en contacto con el administrador.';
          setAuthError(inactiveMsg);
          return { error: new Error(inactiveMsg) };
        }

        if (prof && data.session) {
          void saveOfflineAuthSnapshot({
            session: data.session,
            profile: prof as Profile,
            password,
          });
        }
      }

      return { error: null };
    } catch (err: any) {
      if (isOfflineNetworkError(err)) {
        return await attemptOfflinePasswordLogin(cleanEmail, password);
      }
      const formattedMsg = formatAuthError(err?.message || 'Error al iniciar sesión.');
      setAuthError(formattedMsg);
      return { error: new Error(formattedMsg) };
    }
  }

  // 2. Registro de nuevo usuario mediante invitación
  async function signUpWithInvitation(
    token: string,
    email: string,
    password: string,
    nombre: string,
    avatarUrl: string | null,
    fechaNacimiento?: string | null
  ): Promise<{ error: Error | null }> {
    clearAuthError();
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanFechaNacimiento = (fechaNacimiento || '').trim() || null;

      // Validar invitación
      const { data: invite, error: inviteError } = await supabase
        .from('invitaciones')
        .select('*')
        .eq('token', token)
        .eq('estado', 'pendiente')
        .single();

      if (inviteError || !invite) {
        const invalidMsg = 'La invitación no es válida, ya fue utilizada o ha expirado.';
        setAuthError(invalidMsg);
        return { error: new Error(invalidMsg) };
      }

      // Intento 1: Completar registro vía Edge Function con service role (evita colisiones si ya fue invitado por Supabase Auth)
      try {
        const { data: fnData, error: fnErr } = await supabase.functions.invoke('invite-colaborador', {
          body: {
            action: 'complete-invite',
            token: token.trim(),
            email: cleanEmail,
            password,
            nombre: nombre.trim(),
            avatarUrl,
            fechaNacimiento: cleanFechaNacimiento,
          },
        });

        if (!fnErr && fnData?.success) {
          // Iniciar sesión inmediatamente con las credenciales establecidas
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

          if (signInErr) {
            const formattedMsg = formatAuthError(signInErr);
            setAuthError(formattedMsg);
            return { error: new Error(formattedMsg) };
          }

          return { error: null };
        }
      } catch (fnEx) {
        console.warn('Fallback a registro local de cliente:', fnEx);
      }

      // Intento 2 (Fallback): Crear usuario directamente en Supabase Auth
      const { data: authData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            nombre,
            avatar_url: avatarUrl,
            fecha_nacimiento: cleanFechaNacimiento,
          },
        },
      });

      if (signUpError) {
        const formattedMsg = formatAuthError(signUpError);
        setAuthError(formattedMsg);
        return { error: new Error(formattedMsg) };
      }

      const userId = authData.user?.id;
      if (userId) {
        // Crear perfil con el rol asignado en la invitación y estatus activo
        await supabase
          .from('profiles')
          .upsert({
            id: userId,
            nombre,
            rol: invite.rol || 'aux_instalacion',
            activo: true,
            avatar_url: avatarUrl,
            fecha_nacimiento: cleanFechaNacimiento,
          });

        // Marcar invitación como aceptada
        await supabase
          .from('invitaciones')
          .update({ estado: 'aceptada' })
          .eq('id', invite.id);
      }

      return { error: null };
    } catch (err: any) {
      const formattedMsg = formatAuthError(err?.message || 'Error en el proceso de registro.');
      setAuthError(formattedMsg);
      return { error: new Error(formattedMsg) };
    }
  }

  // 3. Envío de correo para recuperar contraseña
  async function sendPasswordReset(email: string): Promise<{ error: Error | null }> {
    clearAuthError();
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: 'https://nyqlfgnblkmijxspkvpi.supabase.co/functions/v1/invite-colaborador?type=recovery',
      });

      if (error) {
        const formattedMsg = formatAuthError(error);
        setAuthError(formattedMsg);
        return { error: new Error(formattedMsg) };
      }

      return { error: null };
    } catch (err: any) {
      const formattedMsg = formatAuthError(err?.message || 'Error al enviar correo de recuperación.');
      setAuthError(formattedMsg);
      return { error: new Error(formattedMsg) };
    }
  }

  // 4. Actualizar contraseña del usuario autenticado
  async function updatePassword(newPassword: string): Promise<{ error: Error | null }> {
    clearAuthError();
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const formattedMsg = formatAuthError(error);
        setAuthError(formattedMsg);
        return { error: new Error(formattedMsg) };
      }

      if (sessionRef.current && profileRef.current) {
        void saveOfflineAuthSnapshot({
          session: sessionRef.current,
          profile: profileRef.current,
          password: newPassword,
        });
      }

      return { error: null };
    } catch (err: any) {
      const formattedMsg = formatAuthError(err?.message || 'Error al actualizar contraseña.');
      setAuthError(formattedMsg);
      return { error: new Error(formattedMsg) };
    }
  }

  // 5. Cerrar sesión
  async function signOut() {
    explicitSignOutRef.current = true;
    activeUserIdRef.current = null;
    sessionRef.current = null;
    profileRef.current = null;
    pendingPasswordRef.current = null;
    isOfflineSessionRef.current = false;
    await markOfflineExplicitSignOut().catch(() => {});
    void clearCachedProfile();
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    setIsOfflineSession(false);
    setProfile(null);
    setSession(null);
    clearAuthError();
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        isOfflineSession,
        authError,
        clearAuthError,
        refreshProfile,
        signInWithEmail,
        signInOfflineWithBiometrics,
        signUpWithInvitation,
        sendPasswordReset,
        updatePassword,
        signOut,
        isApproved: profile?.activo ?? true,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);