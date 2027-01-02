import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { BlogDetailView } from '../BlogDetailView';

vi.mock('@/layout/page-wrapper', () => ({
  PageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/features/shared/ui/action-buttons/ShareButton.tsx', () => ({
  ShareButton: () => <button>Teilen</button>,
}));
vi.mock('@/features/shared/ui/comments', () => ({ CommentThread: () => null }));
vi.mock('@/features/shared/ui/wiki', async () => ({
  ...(await import('@/features/shared/ui/wiki/EntityWikiMedia')),
  WikiParticipationDirectory: () => null,
  isVisibleWikiParticipationStatus: () => true,
  normalizeWikiParticipationRole: () => null,
  getWikiParticipationName: () => 'Autor',
}));
afterEach(cleanup);

it('uses the compact identity and fallback artwork for a blog with a long title', async () => {
  const title = 'Stadtgarten und Nachbarschaft · ' + 'Bezirksverordnetenversammlung'.repeat(2);
  const action = vi.fn(async () => undefined);
  render(
    <BlogDetailView
      author={{ id: 'author', name: 'Samira Kowalski', handle: 'samira.kowalski' }}
      blogId="blog"
      bloggers={[]}
      canDelete={false}
      canEdit={false}
      commentCount={3}
      comments={[]}
      currentVoteValue={0}
      deleteOpen={false}
      downvotes={0}
      editorUrl="/blog/blog/editor"
      hashtags={[]}
      isLoaded
      isSubscribed={false}
      onAddComment={action}
      onCommentVote={action}
      onConfirmDelete={action}
      onDeleteOpenChange={action}
      onSubscribeToggle={action}
      onVote={action}
      shareContextItem={{ id: 'blog', type: 'blog', title, createdAt: new Date(), commentCount: 3 }}
      subscriberCount={12}
      subscribeLoading={false}
      supporterCount={2}
      title={title}
      upvotes={0}
      viewUrl="/blog/blog"
    />
  );
  const heading = screen.getByRole('heading', { name: title });
  const header = heading.closest<HTMLElement>('[data-wiki-banner]')!;
  const media = header.querySelector<HTMLElement>('[data-wiki-placeholder]')!;
  for (const width of [1200, 390, 320]) {
    await page.viewport(width, 820);
    expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
    expect(media.offsetHeight).toBe(media.offsetWidth);
    expect(media.getBoundingClientRect().right).toBeLessThan(heading.getBoundingClientRect().left);
    expect(
      header.querySelector('[data-slot=entity-metrics]')!.getBoundingClientRect().top
    ).toBeGreaterThan(heading.getBoundingClientRect().bottom);
  }
});
