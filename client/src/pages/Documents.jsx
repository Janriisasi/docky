import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { rpcError } from '@/lib/api';
import { DOC_TYPES, STATUS_LABELS, typeLabel } from '@/lib/format';
import { useMembers } from '@/hooks/useMembers';
import { Icon } from '@/components/Icon';
import { IndexCard, IndexCardSkeleton } from '@/components/IndexCard';
import { Button, ButtonLink, EmptyState, ErrorState, Input, PageHeader, Select, cx } from '@/components/ui';
const FILTER_KEYS = ['type', 'status', 'owner', 'format', 'from', 'to'];
export default function Documents() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const [showFilters, setShowFilters] = useState(FILTER_KEYS.some((k) => params.get(k)));
  const members = useMembers();
  // Debounce typing into the URL so searches are shareable and back-button friendly.
  useEffect(() => {
    if (text === q) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (text.trim()) next.set('q', text);
      else next.delete('q');
      setParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setText(q), [q]);
  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const activeFilters = FILTER_KEYS.filter((k) => params.get(k)).length;
  const results = useQuery({
    queryKey: ['documents', 'search', params.toString()],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_documents', {
        p_query: q || null,
        p_doc_type: params.get('type') || null,
        p_status: params.get('status') || null,
        p_owner: params.get('owner') || null,
        p_from: params.get('from') || null,
        p_to: params.get('to') || null,
        p_format: params.get('format') || null,
        p_limit: 60,
      });
      if (error) throw rpcError(error);
      return data;
    },
  });
  return (
    <>
      <PageHeader
        title="Documents"
        description="Search by words inside the document, title, tag, vendor or index number."
        actions={
          <ButtonLink to="/documents/new" variant="primary" icon="camera">
            Add document
          </ButtonLink>
        }
      />

      <div className="sticky top-16 z-20 -mx-4 mb-6 border-b border-rule bg-desk/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Icon
              name="search"
              size={19}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-steel"
            />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              type="search"
              autoFocus={!!q}
              placeholder="Try “toner”, “DOC-2026-00001” or “Visayan”"
              aria-label="Search documents"
              className="h-12 pl-11 text-[17px]"
            />
          </div>
          <Button
            size="lg"
            icon="filter"
            onClick={() => setShowFilters((s) => !s)}
            aria-expanded={showFilters}
            className="relative"
          >
            <span className="hidden sm:inline">Filters</span>
            {activeFilters > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-margin px-1 text-[12px] font-bold text-card">
                {activeFilters}
              </span>
            )}
          </Button>
        </div>

        {showFilters && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Select
              aria-label="Type"
              value={params.get('type') ?? ''}
              onChange={(e) => setFilter('type', e.target.value)}
            >
              <option value="">Any type</option>
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {typeLabel(t)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              value={params.get('status') ?? ''}
              onChange={(e) => setFilter('status', e.target.value)}
            >
              <option value="">Any status</option>
              {Object.keys(STATUS_LABELS).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Uploaded by"
              value={params.get('owner') ?? ''}
              onChange={(e) => setFilter('owner', e.target.value)}
            >
              <option value="">Anyone</option>
              {members.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name || m.email}
                </option>
              ))}
            </Select>
            <Select
              aria-label="File format"
              value={params.get('format') ?? ''}
              onChange={(e) => setFilter('format', e.target.value)}
            >
              <option value="">Any format</option>
              <option value="pdf">PDF</option>
              <option value="image">Photo or image</option>
            </Select>
            <Input
              type="date"
              aria-label="From date"
              value={params.get('from') ?? ''}
              onChange={(e) => setFilter('from', e.target.value)}
            />
            <Input
              type="date"
              aria-label="To date"
              value={params.get('to') ?? ''}
              onChange={(e) => setFilter('to', e.target.value)}
            />
            {activeFilters > 0 && (
              <button
                className="text-left text-[15px] font-bold text-cabinet hover:underline sm:col-span-2 lg:col-span-6"
                onClick={() => setParams(q ? { q } : {}, { replace: true })}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      <div aria-live="polite">
        {results.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <IndexCardSkeleton key={i} />
            ))}
          </div>
        ) : results.error ? (
          <ErrorState error={results.error} onRetry={() => results.refetch()} />
        ) : results.data.length === 0 ? (
          q || activeFilters ? (
            <EmptyState
              icon="search"
              title="No documents match"
              body="Check the spelling, try a single word from the page, or clear the filters."
            />
          ) : (
            <EmptyState
              icon="camera"
              title="Your files start here"
              body="Documents you scan, upload or that are shared with you will appear as cards."
              action={
                <ButtonLink to="/documents/new" variant="primary" icon="camera">
                  Add a document
                </ButtonLink>
              }
            />
          )
        ) : (
          <>
            <p className={cx('mb-3 text-sm text-steel', results.isFetching && 'opacity-60')}>
              {results.data.length} {results.data.length === 1 ? 'document' : 'documents'}
              {q && (
                <>
                  {' '}
                  matching <b className="text-ink">{q}</b>
                </>
              )}
            </p>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {results.data.map((d) => (
                <IndexCard key={d.id} doc={d} />
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
