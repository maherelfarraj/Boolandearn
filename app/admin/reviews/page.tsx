'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Star, MessageSquare } from 'lucide-react';

interface Review {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  service: { name: string } | null;
  profile: { full_name: string | null } | null;
}

type RatingFilter = 'all' | '5' | '4' | '3' | '2' | '1';

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');

  useEffect(() => {
    async function load() {
      const { data: reviewData } = await supabase
        .from('reviews')
        .select('id, rating, comment, created_at, service:services(name), user_id')
        .order('created_at', { ascending: false });

      if (!reviewData) { setLoading(false); return; }

      const userIds = Array.from(new Set(reviewData.map((r) => r.user_id)));
      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', userIds);

      const profileMap = new Map((profileData ?? []).map((p) => [p.id, p.full_name]));

      const enriched: Review[] = reviewData.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        created_at: r.created_at,
        service: Array.isArray(r.service) ? r.service[0] ?? null : r.service,
        profile: { full_name: profileMap.get(r.user_id) ?? 'Guest' },
      }));

      setReviews(enriched);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = ratingFilter === 'all' ? reviews : reviews.filter((r) => r.rating === parseInt(ratingFilter));
  const avgRating = reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }));

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-foreground">Reviews</h1>
        <p className="text-sm text-muted-foreground mt-1">{reviews.length} review{reviews.length !== 1 ? 's' : ''}</p>
      </div>

      {/* Summary */}
      {!loading && reviews.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div className="bg-card border border-border rounded-2xl p-6 flex items-center gap-5">
            <div className="text-center">
              <p className="text-4xl font-bold text-accent">{avgRating.toFixed(1)}</p>
              <StarsDisplay rating={avgRating} />
              <p className="text-xs text-muted-foreground mt-1">{reviews.length} reviews</p>
            </div>
            <div className="flex-1 space-y-1.5">
              {dist.map(({ n, count }) => (
                <div key={n} className="flex items-center gap-2 text-xs">
                  <span className="w-4 text-right text-muted-foreground">{n}</span>
                  <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                  <div className="flex-1 bg-muted rounded-full h-1.5">
                    <div className="bg-amber-400 h-1.5 rounded-full" style={{ width: reviews.length > 0 ? `${(count / reviews.length) * 100}%` : '0%' }} />
                  </div>
                  <span className="w-4 text-muted-foreground">{count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end sm:justify-start sm:items-end pb-2">
            <Select value={ratingFilter} onValueChange={(v) => setRatingFilter(v as RatingFilter)}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Filter by rating" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Ratings</SelectItem>
                {[5, 4, 3, 2, 1].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} Star{n !== 1 ? 's' : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* Review list */}
      <div className="space-y-3">
        {loading ? (
          [1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <MessageSquare className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No reviews yet.</p>
          </div>
        ) : (
          filtered.map((r) => (
            <div key={r.id} className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">{r.profile?.full_name ?? 'Guest'}</p>
                  <p className="text-xs text-muted-foreground">{r.service?.name ?? '—'}</p>
                </div>
                <div className="text-right shrink-0">
                  <StarsDisplay rating={r.rating} />
                  <p className="text-xs text-muted-foreground mt-1">{format(parseISO(r.created_at), 'MMM d, yyyy')}</p>
                </div>
              </div>
              {r.comment && <p className="text-sm text-muted-foreground italic">&ldquo;{r.comment}&rdquo;</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function StarsDisplay({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-3.5 h-3.5 ${n <= Math.round(rating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30'}`} />
      ))}
    </div>
  );
}
