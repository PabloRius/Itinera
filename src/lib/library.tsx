import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { generateDemoPhotos } from '@/lib/data/demo-data';
import { MemoryRepo } from '@/lib/data/memory-repo';
import { EMPTY_SNAPSHOT, type LibraryRepo, type LibrarySnapshot } from '@/lib/data/repo';
import { SupabaseRepo } from '@/lib/data/supabase-repo';
import { supabase } from '@/lib/supabase/client';

type LibraryState = {
  repo: LibraryRepo;
  data: LibrarySnapshot;
  loading: boolean;
  error: string | null;
  reload(): Promise<void>;
};

const LibraryContext = createContext<LibraryState | null>(null);

let demoRepo: MemoryRepo | null = null;

/**
 * Se vuelve a montar entero al cambiar de usuario (key), así los datos de una cuenta
 * nunca quedan en memoria cuando entra otra.
 */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return <LibraryStore key={session?.user.id ?? 'anon'}>{children}</LibraryStore>;
}

function LibraryStore({ children }: { children: ReactNode }) {
  const { mode, session } = useAuth();
  const signedIn = mode === 'demo' || session != null;
  const repo = useMemo<LibraryRepo>(() => {
    if (mode === 'supabase' && supabase) return new SupabaseRepo(supabase);
    demoRepo ??= new MemoryRepo(generateDemoPhotos());
    return demoRepo;
  }, [mode]);

  const [data, setData] = useState<LibrarySnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await repo.load());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [repo]);

  // Carga inicial (la recarga manual tras importar usa reload()).
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    repo
      .load()
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [repo, signedIn]);

  return <LibraryContext value={{ repo, data, loading, error, reload }}>{children}</LibraryContext>;
}

export function useLibrary(): LibraryState {
  const ctx = use(LibraryContext);
  if (!ctx) throw new Error('useLibrary fuera de LibraryProvider');
  return ctx;
}
