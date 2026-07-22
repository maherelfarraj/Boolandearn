'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, X } from 'lucide-react';

function humanize(v: string): string {
  return v
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export default function DirectoryFilter({
  initialQuery,
  initialType,
  businessTypes,
}: {
  initialQuery: string;
  initialType: string;
  businessTypes: string[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [type, setType] = useState(initialType);
  const [isPending, startTransition] = useTransition();

  function apply(nextQuery: string, nextType: string) {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set('q', nextQuery.trim());
    if (nextType.trim()) params.set('type', nextType.trim());
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/directory?${qs}` : '/directory');
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    apply(query, type);
  }

  function clearAll() {
    setQuery('');
    setType('');
    apply('', '');
  }

  const hasFilter = query.trim() || type.trim();

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or description..."
            className="pl-9 h-11"
          />
        </div>
        <Button type="submit" className="h-11 px-6" disabled={isPending}>
          Search
        </Button>
        {hasFilter && (
          <Button type="button" variant="ghost" className="h-11 px-4" onClick={clearAll} disabled={isPending}>
            <X className="w-4 h-4 mr-1" /> Clear
          </Button>
        )}
      </form>

      {businessTypes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-widest text-muted-foreground mr-2">Type:</span>
          <button
            type="button"
            onClick={() => { setType(''); apply(query, ''); }}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              !type
                ? 'bg-accent text-accent-foreground border-accent'
                : 'bg-background text-muted-foreground border-border hover:border-accent/50 hover:text-foreground'
            }`}
          >
            All
          </button>
          {businessTypes.map((bt) => (
            <button
              key={bt}
              type="button"
              onClick={() => { setType(bt); apply(query, bt); }}
              className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                type.toLowerCase() === bt.toLowerCase()
                  ? 'bg-accent text-accent-foreground border-accent'
                  : 'bg-background text-muted-foreground border-border hover:border-accent/50 hover:text-foreground'
              }`}
            >
              {humanize(bt)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
