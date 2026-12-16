import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  const userId = session?.user.id;
  const profileQ = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, company:companies(name)')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const value = useMemo(
    () => ({
      session,
      profile: profileQ.data ?? null,
      companyName: profileQ.data?.company?.name ?? null,
      // isPending (not isLoading): offline, the profile query is paused, and a paused query is
      // still waiting. Treating it as "loaded, no company" would send you to onboarding.
      loading: !ready || (!!userId && profileQ.isPending),
      isAdmin: profileQ.data?.role === 'admin',
      refreshProfile: () => profileQ.refetch(),
      signOut: async () => {
        await supabase.auth.signOut();
        qc.clear();
      },
    }),
    [session, profileQ.data, profileQ.isLoading, ready, userId, qc, profileQ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
/** Signed-in, company-assigned user. Only use under <RequireCompany>. */
export function useMe() {
  const { profile, ...rest } = useAuth();
  if (!profile?.company_id) throw new Error('useMe requires a company member');
  return { me: profile, ...rest };
}
