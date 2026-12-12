import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
/** Bell data + live inserts over Supabase Realtime (RLS-filtered to this user). */
export function useNotifications(userId) {
  const qc = useQueryClient();
  const key = ['notifications', userId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          const n = payload.new;
          qc.setQueryData(key, (old) => [n, ...(old ?? []).filter((x) => x.id !== n.id)].slice(0, 30));
          toast(n.message);
          // Related lists may have changed (review queue, shared docs, comments).
          qc.invalidateQueries({ queryKey: ['dashboard'] });
          if (n.document_id) qc.invalidateQueries({ queryKey: ['document', n.document_id] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const markRead = async (ids) => {
    const now = new Date().toISOString();
    qc.setQueryData(key, (old) =>
      (old ?? []).map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)),
    );
    let req = supabase.from('notifications').update({ read_at: now }).is('read_at', null);
    if (ids) req = req.in('id', ids);
    await req;
  };
  const items = q.data ?? [];
  return { items, unread: items.filter((n) => !n.read_at).length, loading: q.isLoading, markRead };
}
