import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authed/group/$id/blog/')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/group/$id/blogs-and-statements', params: { id: params.id } });
  },
  component: () => null,
});
