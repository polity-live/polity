import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SearchPage } from '@/features/search/SearchPage';
import { useSearchPreloads } from '@/zero/preloads';

const textParam = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .transform(value => String(value))
  .optional()
  .catch(undefined);

const searchSchema = z.object({
  q: textParam,
  types: z.string().optional().catch(undefined),
  range: z.enum(['all', 'today', 'week', 'month', 'year']).optional().catch(undefined),
  topics: textParam,
  hashtag: textParam,
  engagement: z.enum(['all', 'popular', 'rising', 'discussed']).optional().catch(undefined),
  sort: z.enum(['recent', 'engagement', 'trending']).optional().catch(undefined),
  view: z.enum(['list', 'spatial', 'compact']).optional().catch(undefined),
  result: z.string().optional().catch(undefined),
});

export const Route = createFileRoute('/_authed/search')({
  validateSearch: search => searchSchema.parse(search),
  component: SearchRoute,
});

function SearchRoute() {
  const search = Route.useSearch();
  useSearchPreloads(search);

  return <SearchPage />;
}
