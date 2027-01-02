/* @vitest-environment jsdom */

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  viewProps: undefined as any,
  operation: {
    userId: 'u',
    groupName: 'G',
    links: [],
    linkDialogOpen: false,
    setLinkDialogOpen: vi.fn(),
    handleAddLink: vi.fn(),
    payments: [],
    summary: {},
    incomeData: [],
    expenditureData: [],
    todos: [],
    todoViewMode: 'kanban',
    setTodoViewMode: vi.fn(),
    toggleTodoComplete: vi.fn(),
  },
}));
vi.mock('@/features/groups/hooks/useGroupOperationPage', () => ({
  useGroupOperationPage: () => mocks.operation,
}));
vi.mock('../GroupOperationPageContainerView', () => ({
  GroupOperationPageView: (props: any) => {
    mocks.viewProps = props;
    return <div />;
  },
}));

import { AuthorizedGroupOperationPage } from '../AuthorizedGroupOperationPage';

const props = {
  canManageDatasets: true,
  canManageDocuments: true,
  canManageLinks: true,
  canManagePayments: true,
  canManageTodos: true,
  canViewDatasets: true,
  canViewDocuments: true,
  canViewLinks: true,
  canViewPayments: true,
  canViewTodos: true,
  groupId: 'g',
};
afterEach(cleanup);
describe('AuthorizedGroupOperationPage navigation', () => {
  it('ignores empty hashes and hashes without a section id', () => {
    const page = render(<AuthorizedGroupOperationPage {...props} hash="" />);
    expect(mocks.viewProps.section).toBeUndefined();
    page.rerender(<AuthorizedGroupOperationPage {...props} hash="#" />);
    expect(mocks.viewProps.section).toBeUndefined();
  });
  it.each([
    ['#payments', 'payments'],
    ['todos', 'todo'],
    ['#datasets', 'datasets'],
    ['#links', 'links'],
    ['#documents', 'documents'],
    ['#unknown', undefined],
    ['', undefined],
  ])('maps legacy %s links to a single operation tab', (hash, expected) => {
    render(<AuthorizedGroupOperationPage {...props} hash={hash} />);
    expect(mocks.viewProps.section).toBe(expected);
  });
  it('prioritizes the linked tab over a stale hash', () => {
    render(<AuthorizedGroupOperationPage {...props} section="links" hash="todos" />);
    expect(mocks.viewProps.section).toBe('links');
  });
});
