import { createFileRoute, useRouter } from '@tanstack/react-router';
import { z } from 'zod';
import { AccessDenied } from '@/features/auth/ui/AccessDenied';
import { UserEdit } from '@/features/users/ui/UserEdit';
import { useAuth } from '@/providers/auth-provider';
import { stripeRedirectSearchSchema } from '@/features/payments/logic/stripeRedirectSearch';

const settingsSearchSchema = z.object({
  tab: z
    .enum(['basic-info', 'preferences', 'subscriptions', 'passwords', 'notifications', 'ai'])
    .catch('basic-info')
    .optional(),
  ...stripeRedirectSearchSchema.shape,
});

type SettingsTab = NonNullable<z.infer<typeof settingsSearchSchema>['tab']>;

export const Route = createFileRoute('/_authed/user/$id/settings')({
  validateSearch: settingsSearchSchema,
  component: UserSettingsPage,
});

function UserSettingsPage() {
  const { id } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { history } = useRouter();

  const { user } = useAuth();

  if (!user || user.id !== id) {
    return <AccessDenied />;
  }

  return (
    <UserEdit
      userId={id}
      activeTab={tab ?? 'basic-info'}
      onCancel={() => {
        if (history.canGoBack()) {
          history.back();
          return;
        }
        void navigate({ to: '/user/$id', params: { id }, replace: true });
      }}
      onTabChange={nextTab =>
        navigate({
          search: previous => ({
            ...previous,
            tab: settingsSearchSchema.shape.tab.parse(nextTab) as SettingsTab,
          }),
          replace: true,
        })
      }
    />
  );
}
