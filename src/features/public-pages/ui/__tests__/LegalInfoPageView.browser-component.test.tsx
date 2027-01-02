import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { LegalInfoPageView } from '../LegalInfoPageView';

it('aligns the legal heading with the copy and keeps long German titles readable on a narrow phone', async () => {
  await page.viewport(320, 720);
  render(
    <LegalInfoPageView
      title="Datenschutzerklärung"
      subtitle="Zum Schutz persönlicher Daten"
      lastUpdated="Stand heute"
      sections={[
        { key: 'overview', title: 'Überblick', paragraphs: ['Wichtige Informationen'], items: [] },
        { key: 'details', title: 'Weitere Hinweise', paragraphs: ['x'.repeat(160)], items: [] },
      ]}
      relatedTitle="Weitere Informationen"
      relatedDescription="Verwandte Themen"
      relatedLinks={[]}
    />
  );
  await document.fonts.ready;
  const title = screen.getByRole('heading', { name: 'Datenschutzerklärung' });
  const first = screen.getByText('Wichtige Informationen');
  const second = screen.getByText('Weitere Hinweise').closest('section')!;
  expect(title.getBoundingClientRect().height).toBeLessThanOrEqual(
    Math.ceil(parseFloat(getComputedStyle(title).lineHeight))
  );
  expect(first.getBoundingClientRect().left).toBe(title.getBoundingClientRect().left);
  expect(getComputedStyle(second).marginTop).toBe('0px');
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
});
