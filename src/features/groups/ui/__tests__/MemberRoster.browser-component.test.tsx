import type { ReactNode } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { MemberRightsDialog } from '../MemberRightsDialog';
import { ActiveMembersTable } from '../ActiveMembersTable';

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#person" className={className}>
      {children}
    </a>
  ),
  useElementScrollRestoration: () => undefined,
}));

vi.mock('react-i18next', async importOriginal => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').at(-1) }),
}));

const member = {
  id: 'm1',
  user: { id: 'p1', first_name: 'Alexandra', last_name: 'Lange', handle: 'alexandra.lange' },
  created_at: new Date(2026, 11, 23).getTime(),
  roles: [{ id: 'r1', name: 'StellvertretendeVersammlungsleitung' }],
  baseGroup: { id: 'g1', name: 'Nachbarschaftsrat Nord' },
  partGroup: { id: 'g2', name: 'Organisationsteam Spielplätze' },
};

it.each([false, true])(
  'reflows an active roster without losing roles, dates or actions (local window: %s)',
  async virtual => {
    await page.viewport(1280, 790);
    const onOpenRightsDialog = vi.fn(),
      onSortChange = vi.fn();
    const { container } = render(
      <div style={{ width: '100%', maxWidth: '100%' }}>
        <ActiveMembersTable
          title="Teilnehmende"
          members={[member]}
          scrollRestorationId={virtual ? 'member-test' : undefined}
          sort={{ field: 'user', direction: 'asc' }}
          onSortChange={onSortChange}
          onOpenRightsDialog={onOpenRightsDialog}
          onOpenChangeRoleDialog={vi.fn()}
          onRemove={vi.fn()}
          showProvenanceColumns
        />
      </div>
    );
    const table = screen.getByRole('table', { name: 'Teilnehmende' });
    const row = (await screen.findByText('Alexandra Lange')).closest('tr')!;
    const actions = row.querySelector('td[data-column="actions"]')!;
    const open = actions.querySelector('button')!;
    expect(getComputedStyle(actions).position).toBe('sticky');
    open.focus();
    for (const size of [680, 358, 280]) {
      const host = container.firstElementChild as HTMLElement;
      host.style.width = size + 'px';
      await expect.poll(() => getComputedStyle(actions).position).toBe('static');
      expect(table.parentElement!.scrollWidth).toBeLessThanOrEqual(size);
      expect(document.activeElement).toBe(open);
      const cells = [...row.querySelectorAll('td')];
      expect(cells).toHaveLength(6);
      for (const cell of cells) {
        expect(cell.scrollWidth, cell.dataset.column).toBeLessThanOrEqual(cell.clientWidth + 1);
        const box = cell.getBoundingClientRect();
        expect(box.height).toBeGreaterThan(0);
        if (cell === actions) continue;
        const buttons = actions.getBoundingClientRect();
        expect(
          box.right <= buttons.left ||
            box.left >= buttons.right ||
            box.bottom <= buttons.top ||
            box.top >= buttons.bottom
        ).toBe(true);
      }
      for (const button of actions.querySelectorAll('button')) {
        expect(button.offsetWidth).toBeGreaterThanOrEqual(44);
        expect(button.offsetHeight).toBeGreaterThanOrEqual(44);
      }
    }
    expect(screen.getByRole('columnheader', { name: 'user' }).getAttribute('aria-sort')).toBe(
      'ascending'
    );
    expect(screen.getByRole('columnheader', { name: 'role' }).hasAttribute('aria-sort')).toBe(
      false
    );
    expect(screen.getByRole('link', { name: 'Alexandra Lange @alexandra.lange' })).toBeTruthy();
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    fireEvent.click(open);
    expect(onOpenRightsDialog).toHaveBeenCalledWith(member);
    fireEvent.click(screen.getByRole('button', { name: 'role' }));
    expect(onSortChange).toHaveBeenCalledWith('role');
  }
);

it('fits granted rights and their sources inside an adaptive management sheet', async () => {
  await page.viewport(320, 640);
  render(
    <MemberRightsDialog
      isOpen
      membership={{
        ...member,
        roles: [
          {
            id: 'editor',
            name: 'Authors',
            action_rights: [{ resource: 'amendments', action: 'manage' }],
          },
        ],
      }}
      onOpenChange={vi.fn()}
      onNavigateToUser={vi.fn()}
    />
  );
  const dialog = await screen.findByRole('dialog');
  const table = screen.getByRole('table', { name: 'effectiveRight' });
  const fits = () =>
    [dialog, table.parentElement!, ...table.querySelectorAll('td')].every(
      element => element.scrollWidth <= element.clientWidth + 1
    );
  await expect.poll(() => Math.round(dialog.getBoundingClientRect().bottom)).toBe(innerHeight);
  expect(dialog.getBoundingClientRect().width).toBe(innerWidth);
  expect(fits()).toBe(true);
  const grant = table.querySelector('td[data-column="grantedBy"]')!;
  expect(grant.textContent).toContain('Authors');
  expect(grant.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    table.querySelector('td')!.getBoundingClientRect().bottom
  );
  await page.viewport(1180, 800);
  await expect.poll(() => dialog.getBoundingClientRect().width).toBeLessThan(innerWidth);
  expect(fits()).toBe(true);
  expect(grant.getBoundingClientRect().left).toBeGreaterThanOrEqual(
    table.querySelector('td')!.getBoundingClientRect().right - 1
  );
});
