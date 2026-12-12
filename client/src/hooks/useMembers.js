import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
/** Everyone in the caller's company (RLS limits profiles to coworkers). */
export function useMembers() {
  return useQuery({
    queryKey: ['members'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .not('company_id', 'is', null)
        .order('full_name');
      if (error) throw error;
      return data;
    },
  });
}
/** People who can approve documents: reviewers and admins. */
export function useReviewers() {
  return useQuery({
    queryKey: ['reviewers'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .in('role', ['reviewer', 'admin'])
        .not('company_id', 'is', null);
      if (error) throw error;
      return data;
    },
  });
}
