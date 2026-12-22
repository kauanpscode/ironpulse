import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  countPendingSyncRows,
  getActiveUserId,
  getDatabase,
  getInitialSyncSummary,
  isNeonConfigured,
  seedDatabaseIfNeeded,
  syncWithNeon,
} from '../database';
import type { CloudSyncSummary } from '../types';

interface AppContextValue {
  isReady: boolean;
  initError: string | null;
  dataVersion: number;
  bumpDataVersion: () => void;
  cloudSync: CloudSyncSummary;
  triggerCloudSync: () => Promise<void>;
}

const DEFAULT_SYNC: CloudSyncSummary = {
  state: 'idle',
  configured: false,
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

const AppContext = createContext<AppContextValue>({
  isReady: false,
  initError: null,
  dataVersion: 0,
  bumpDataVersion: () => {},
  cloudSync: DEFAULT_SYNC,
  triggerCloudSync: async () => {},
});

export function AppProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [cloudSync, setCloudSync] = useState<CloudSyncSummary>(DEFAULT_SYNC);
  const syncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerCloudSync = useCallback(async () => {
    if (!isNeonConfigured()) {
      try {
        const db = await getDatabase();
        const pending = await countPendingSyncRows(db);
        setCloudSync((prev) => ({
          ...prev,
          configured: false,
          state: 'offline',
          pendingCount: pending,
        }));
      } catch {
        // Ignore
      }
      return;
    }

    setCloudSync((prev) => ({
      ...prev,
      configured: true,
      state: 'syncing',
      lastError: null,
    }));

    try {
      const db = await getDatabase();
      const userId = getActiveUserId();
      const res = await syncWithNeon(db, userId);

      setCloudSync({
        configured: res.status !== 'unconfigured',
        state:
          res.status === 'synced'
            ? 'synced'
            : res.status === 'error'
            ? 'error'
            : 'offline',
        pendingCount: res.pendingRemaining,
        lastSyncedAt: res.lastSyncedAt,
        lastError: res.error ?? null,
      });

      if (res.pulledRows > 0) {
        setDataVersion((v) => v + 1);
      }
    } catch (err) {
      setCloudSync((prev) => ({
        ...prev,
        state: 'offline',
        lastError: err instanceof Error ? err.message : 'Sem conexão',
      }));
    }
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
    if (syncDebounceRef.current) {
      clearTimeout(syncDebounceRef.current);
    }
    // Gentle debounced background sync so offline writes stay instant and online writes batch cleanly
    syncDebounceRef.current = setTimeout(() => {
      void triggerCloudSync();
    }, 2500);
  }, [triggerCloudSync]);

  useEffect(() => {
    let mounted = true;
    async function bootstrap(): Promise<void> {
      try {
        const db = await getDatabase();
        await seedDatabaseIfNeeded(db);
        const initial = await getInitialSyncSummary(db);
        if (mounted) {
          setCloudSync(initial);
          setIsReady(true);
        }
        // Non-blocking initial sync (if offline, silently keeps local SQLite working)
        void triggerCloudSync();
      } catch (err) {
        if (mounted) {
          setInitError(
            err instanceof Error ? err.message : 'Erro ao inicializar o aplicativo.'
          );
        }
      }
    }
    void bootstrap();
    return () => {
      mounted = false;
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current);
      }
    };
  }, [triggerCloudSync]);

  // Auto-sync when app returns to foreground (picks up connectivity after leaving gym)
  useEffect(() => {
    if (!isReady) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void triggerCloudSync();
      }
    });
    return () => sub.remove();
  }, [isReady, triggerCloudSync]);

  return (
    <AppContext.Provider
      value={{
        isReady,
        initError,
        dataVersion,
        bumpDataVersion,
        cloudSync,
        triggerCloudSync,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  return useContext(AppContext);
}
