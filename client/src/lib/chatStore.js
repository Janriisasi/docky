// Chat state lives outside the page, so leaving Ask DocKy doesn't lose it
// (even while an answer is loading). Supabase keeps it across refreshes.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { callFunction } from './api';

const empty = () => ({
  chats: [],
  threads: {}, // conversation id -> messages
  activeId: null, // null = a new, unsent chat
  pendingId: null, // conversation waiting for an answer
  openingId: null,
  loading: true,
  loadFailed: false,
  notice: '',
});
let state = empty();
let userId = null;
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((notify) => notify());
}
const addMessage = (id, msg) =>
  set({ threads: { ...state.threads, [id]: [...(state.threads[id] ?? []), msg] } });

async function load(owner) {
  set({ loading: true, loadFailed: false, notice: '' });
  const { data, error } = await supabase
    .from('chat_conversations')
    .select('id, title, updated_at')
    .order('updated_at', { ascending: false })
    .limit(50);
  if (owner !== userId) return;
  if (error) {
    set({ loading: false, loadFailed: true, notice: "Couldn't load your past chats." });
    return;
  }
  set({ chats: data.map((c) => ({ ...c, saved: true })), loading: false });
  if (data.length) openChat(data[0].id);
}

// Reset on login/logout so one user never sees another's chats.
supabase.auth.onAuthStateChange((_event, session) => {
  const id = session?.user?.id ?? null;
  if (id === userId) return;
  userId = id;
  set(empty());
  // Deferred: Supabase can deadlock if queried inside this callback.
  if (id) setTimeout(() => load(id), 0);
});

export function retryLoad() {
  if (userId && state.loadFailed) load(userId);
}

export function newChat() {
  set({ activeId: null, notice: '' });
}

export async function openChat(id) {
  const owner = userId;
  set({ activeId: id, notice: '' });
  if (state.threads[id]) return;
  set({ openingId: id });
  const { data, error } = await supabase
    .from('chat_messages')
    .select('question, answer, sources')
    .eq('conversation_id', id)
    .order('id');
  if (owner !== userId) return;
  if (state.openingId === id) set({ openingId: null });
  if (error) {
    set({ notice: "Couldn't open that chat. Select it again to retry." });
    return;
  }
  const msgs = data.flatMap((row) => [
    { role: 'user', text: row.question },
    { role: 'ai', text: row.answer, sources: row.sources },
  ]);
  set({ threads: { ...state.threads, [id]: msgs } });
}

async function save(id, question, r) {
  const chat = state.chats.find((c) => c.id === id);
  if (!chat) return null;
  if (!chat.saved) {
    const { error } = await supabase.from('chat_conversations').insert({ id, title: chat.title });
    if (error) return error;
  }
  const updated = { ...chat, saved: true, updated_at: new Date().toISOString() };
  set({ chats: [updated, ...state.chats.filter((c) => c.id !== id)] });
  const { error } = await supabase
    .from('chat_messages')
    .insert({ conversation_id: id, question, answer: r.answer, sources: r.sources ?? [] });
  return error;
}

export async function ask(question) {
  const text = question.trim();
  const { activeId, pendingId, loading, threads } = state;
  if (!text || pendingId || loading || (activeId && !threads[activeId])) return false;

  const owner = userId;
  const id = activeId ?? crypto.randomUUID();
  if (!activeId) {
    const chat = { id, title: text.slice(0, 80), updated_at: new Date().toISOString(), saved: false };
    set({ activeId: id, chats: [chat, ...state.chats] });
  }
  addMessage(id, { role: 'user', text });
  set({ pendingId: id, notice: '' });

  try {
    const r = await callFunction('ask-documents', { question: text, conversation_id: id });
    if (owner !== userId) return true;
    addMessage(id, { role: 'ai', text: r.answer, sources: r.sources });
    const error = await save(id, text, r);
    if (error && owner === userId) set({ notice: "That answer couldn't be saved to your history." });
  } catch (e) {
    if (owner === userId) addMessage(id, { role: 'ai', text: e.message, error: true });
  } finally {
    if (owner === userId) set({ pendingId: null });
  }
  return true;
}

export async function deleteChat(id) {
  if (state.pendingId === id) return;
  if (state.chats.find((c) => c.id === id)?.saved) {
    const { error } = await supabase.from('chat_conversations').delete().eq('id', id);
    if (error) {
      set({ notice: "Couldn't delete that chat. Try again." });
      return;
    }
  }
  const { [id]: _removed, ...threads } = state.threads;
  set({
    threads,
    chats: state.chats.filter((c) => c.id !== id),
    activeId: state.activeId === id ? null : state.activeId,
    notice: '',
  });
}

export async function renameChat(id, title) {
  const name = title.trim().slice(0, 80);
  const old = state.chats.find((c) => c.id === id)?.title;
  if (!name || old === undefined || name === old) return;
  const apply = (next) =>
    set({ chats: state.chats.map((c) => (c.id === id ? { ...c, title: next } : c)) });
  apply(name);
  set({ notice: '' });
  const { error } = await supabase.from('chat_conversations').update({ title: name }).eq('id', id);
  if (error) {
    apply(old);
    set({ notice: "Couldn't rename that chat. Try again." });
  }
}

const subscribe = (notify) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

export const useChat = () => useSyncExternalStore(subscribe, () => state);