'use client';

import { useTranslation } from '@/features/shared/hooks/use-translation';
import { CreateDashboardView, type CreateDashboardSectionViewModel } from './CreateDashboardView';

export function CreateDashboard() {
  const { t } = useTranslation();

  const sections: CreateDashboardSectionViewModel[] = [
    {
      key: 'core',
      title: t('pages.create.dashboard.core'),
      items: [
        {
          href: '/create/group',
          entity: 'group',
          title: t('pages.create.group.pageTitle'),
          description: t('pages.create.group.description'),
        },
        {
          href: '/create/event',
          entity: 'event',
          title: t('pages.create.event.pageTitle'),
          description: t('pages.create.event.description'),
        },
        {
          href: '/create/amendment',
          entity: 'amendment',
          title: t('pages.create.amendment.pageTitle'),
          description: t('pages.create.amendment.description'),
        },
        {
          href: '/create/blog-entry',
          entity: 'blog',
          title: t('pages.create.blog.pageTitle'),
          description: t('pages.create.blog.description'),
        },
        {
          href: '/create/studio-project',
          entity: 'studio',
          title: t('pages.create.studioProject.title'),
          description: t('pages.create.studioProject.description'),
        },
      ],
    },
    {
      key: 'operational',
      title: t('pages.create.dashboard.operational'),
      items: [
        {
          href: '/create/todo',
          entity: 'todo',
          title: t('pages.create.todo.pageTitle'),
          description: t('pages.create.todo.description'),
        },
        {
          href: '/create/statement',
          entity: 'statement',
          title: t('pages.create.statement.pageTitle'),
          description: t('pages.create.statement.description'),
        },
        {
          href: '/create/payment',
          entity: 'transaction',
          title: t('pages.create.payment.pageTitle'),
          description: t('pages.create.payment.description'),
        },
      ],
    },
    {
      key: 'event-options',
      title: t('pages.create.dashboard.eventOptions'),
      items: [
        {
          href: '/create/agenda-item',
          entity: 'agenda_item',
          title: t('pages.create.agendaItem.pageTitle'),
          description: t('pages.create.agendaItem.description'),
        },
        {
          href: '/create/election-candidate',
          entity: 'role',
          title: t('pages.create.electionCandidate.pageTitle'),
          description: t('pages.create.electionCandidate.description'),
        },
      ],
    },
  ];

  return (
    <CreateDashboardView sections={sections} accessibleTitle={t('pages.create.dashboard.title')} />
  );
}
