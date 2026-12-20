import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { getLegacyTopicCanonicalRoute } from '@/features/docs/logic/docsRegistry';

export const Route = createFileRoute('/docs/$topic')({
  beforeLoad: ({ params }) => {
    const canonicalRoute = getLegacyTopicCanonicalRoute(params.topic);
    if (!canonicalRoute) throw notFound();
    throw redirect({ to: canonicalRoute as never, replace: true });
  },
});
