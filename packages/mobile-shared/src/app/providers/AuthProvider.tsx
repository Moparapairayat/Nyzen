import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { setUnauthorizedHandler } from '../../lib/api/client';
import { onSessionRenewed } from '../../lib/api/sessionRenewal';
import { getActiveSession, setActiveSession } from '../../lib/api/sessionHolder';
import { sessionStore, Session, AuthStage } from '../../lib/storage/secureStore';
import { queryClient } from '../../lib/api/queryClient';
import { deviceKey } from '../../lib/storage/deviceKey';
import { authService } from '../../lib/api/auth';
import { appLock } from '../../lib/storage/appLock';
import { kycApi } from '../../features/kyc/api';
import { initializeOneSignal, syncOneSignalUser } from '../../lib/device/notifications/oneSignal';

export type AuthStatus = 'loading' | 'signedOut' | 'pending' | 'signedIn';

type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  signIn: (session: Session, stage?: AuthStage) => Promise<void>;
  signOut: (remote?: boolean) => Promise<void>;
  updateStage: (stage: AuthStage) => Promise<void>;
  updateSession: (next: Partial<Session>) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function inferAuthStage(user?: Record<string, any> | null): AuthStage {
  if (!user) return 'ready';

  const nextStep = String(user.profile_completeness?.next_step ?? '').trim();
  // Registration/profile completion runs in dedicated signup screens.
  // Keep auth session stage focused on KYC gating only.
  if (nextStep === 'complete_kyc') return 'kyc';

  const kv = Number(user.kv ?? 0);
  if (kv !== 1) return 'kyc';
  return 'ready';
}

function resolveStage(current: Session, incomingStage?: AuthStage): AuthStage {
  if (incomingStage) return incomingStage;
  return current.stage ?? inferAuthStage(current.user as Record<string, any>) ?? 'ready';
}

function syncSessionHolder(value: Session | null) {
  setActiveSession(value);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const bootstrap = async () => {
      const start = Date.now();
      // The old fingerprint login kept a whole session readable without a touch; remove it.
      void deviceKey.dropOldSession();
      const stored = await sessionStore.get();
      let nextStatus: AuthStatus = 'signedOut';
      if (stored) {
        const storedBalance =
          (stored.user as any)?.balance ??
          (stored.user as any)?.wallet_balance ??
          (stored.user as any)?.available_balance ??
          (stored.user as any)?.current_balance;
        let normalizedUser =
          storedBalance === undefined || storedBalance === null
            ? { ...stored.user, balance: 0 }
            : stored.user;

        let nextSession: Session | null = {
          ...stored,
          // "profile" only holds a new account on the welcome screens; after a restart, go by the account.
          stage: stored.stage === 'profile' ? inferAuthStage(stored.user as Record<string, any>) : resolveStage(stored, stored.stage),
          user: normalizedUser,
        };
        syncSessionHolder(nextSession);

        try {
          const me = await authService.me();
          const latestUser = me.data?.user;
          if (latestUser && nextSession) {
            normalizedUser = {
              ...nextSession.user,
              ...latestUser,
              balance:
                latestUser.balance ??
                (nextSession.user as any)?.balance ??
                0,
            };
            nextSession = {
              ...nextSession,
              user: normalizedUser,
              stage: inferAuthStage(normalizedUser),
            };
          }
        } catch (error: any) {
          const statusCode = Number(error?.response?.status ?? 0);
          if (statusCode === 401 || statusCode === 403) {
            nextSession = null;
          }
        }

        if (nextSession) {
          const resolvedStage = resolveStage(nextSession, nextSession.stage);
          nextSession = { ...nextSession, stage: resolvedStage };
          setSession(nextSession);
          syncSessionHolder(nextSession);
          nextStatus = resolvedStage !== 'ready' ? 'pending' : 'signedIn';
          await sessionStore.set(nextSession);
        } else {
          await sessionStore.clear();
          setSession(null);
          syncSessionHolder(null);
          nextStatus = 'signedOut';
        }
      } else {
        nextStatus = 'signedOut';
        syncSessionHolder(null);
      }
      const elapsed = Date.now() - start;
      // Keep splash briefly for visual continuity, but don't block auth flow.
      const delay = Math.max(0, 600 - elapsed);
      setTimeout(() => {
        setStatus(nextStatus);
      }, delay);
    };
    bootstrap();
  }, []);

  useEffect(() => {
    void initializeOneSignal();
  }, []);

  const signIn = async (next: Session, stage?: AuthStage) => {
    const normalizedUser = {
      ...next.user,
      balance:
        (next.user as any)?.balance ??
        (next.user as any)?.wallet_balance ??
        (next.user as any)?.available_balance ??
        (next.user as any)?.current_balance ??
        0,
    };
    const session = { ...next, user: normalizedUser };
    const resolvedStage = resolveStage(session, stage);
    const sessionWithStage = { ...session, stage: resolvedStage };
    // They just proved who they are: the app lock shouldn't ask again straight away.
    appLock.noteUnlocked();
    // Update UI first so sign-in feels instant on slower devices.
    setSession(sessionWithStage);
    syncSessionHolder(sessionWithStage);
    setStatus(resolvedStage !== 'ready' ? 'pending' : 'signedIn');
    void sessionStore.set(sessionWithStage);

    const kv = Number((sessionWithStage.user as any)?.kv ?? 0);
    if (kv !== 1) {
      // Didit webhook can arrive after login; force a lightweight refresh so KYC state is not stuck on stale pending.
      void (async () => {
        try {
          const refreshed = await kycApi.getDiditKycSessionStatus({ refresh: true });
          const payload = (refreshed?.data ?? {}) as Record<string, any>;
          const diditStatus = String(payload.kyc_status ?? payload?.didit?.status ?? '').trim().toLowerCase();
          if (!['approved', 'verified', 'success'].includes(diditStatus)) {
            return;
          }

          const me = await authService.me();
          const latestUser = (me?.data?.user ?? {}) as Record<string, any>;
          const nextUser: any = {
            ...(sessionWithStage.user as Record<string, any>),
            ...latestUser,
            id: latestUser.id ?? (sessionWithStage.user as any)?.id ?? 0,
            kv: 1,
            profile_completeness: {
              ...(latestUser.profile_completeness ?? (sessionWithStage.user as any)?.profile_completeness ?? {}),
              next_step: 'ready',
              missing: [],
            },
          };
          const updated: Session = { ...sessionWithStage, user: nextUser, stage: 'ready' };
          setSession(updated);
          syncSessionHolder(updated);
          setStatus('signedIn');
          void sessionStore.set(updated);
        } catch {
          // Non-blocking refresh: keep sign-in resilient when provider sync is temporarily unavailable.
        }
      })();
    }
  };

  const signOut = async (remote = true) => {
    const current =
      session ??
      getActiveSession() ??
      (await sessionStore.get());
    if (remote && current?.token) {
      try {
        await authService.logout({ refresh_token: current.refreshToken });
      } catch {
        // Keep local sign-out resilient even if sync is temporarily unavailable.
      }
    }
    setSession(null);
    syncSessionHolder(null);
    setStatus('signedOut');
    // Cached balances, transactions and profile belong to this account; the next
    // person to sign in on this phone must never see them.
    queryClient.clear();
    void sessionStore.clear();
  };

  const updateStage = async (stage: AuthStage) => {
    if (!session) return;
    const next = { ...session, stage };
    setSession(next);
    syncSessionHolder(next);
    setStatus(stage !== 'ready' ? 'pending' : 'signedIn');
    void sessionStore.set(next);
  };

  const updateSession = async (next: Partial<Session>) => {
    if (!session) return;
    const merged = { ...session, ...next };
    setSession(merged);
    syncSessionHolder(merged);
    setStatus(merged.stage && merged.stage !== 'ready' ? 'pending' : 'signedIn');
    void sessionStore.set(merged);
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void signOut(false);
    });
  }, [session]);

  // The API renewed an expired session in the background: keep it, so a restart stays signed in.
  useEffect(
    () =>
      onSessionRenewed((renewed) => {
        setSession((previous) => (previous ? { ...previous, token: renewed.token, refreshToken: renewed.refreshToken } : previous));
        void sessionStore.get().then((stored) =>
          stored ? sessionStore.set({ ...stored, token: renewed.token, refreshToken: renewed.refreshToken }) : undefined,
        );
      }),
    [],
  );

  useEffect(() => {
    void syncOneSignalUser((session?.user as Record<string, any>) ?? null);
  }, [session]);

  const value = useMemo(
    () => ({ status, session, signIn, signOut, updateStage, updateSession }),
    [status, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
