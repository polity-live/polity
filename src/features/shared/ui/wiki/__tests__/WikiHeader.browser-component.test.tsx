import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '@/styles.css';
import { StatsBar } from '../../layout/StatsBar';
import { ActionBar } from '../../layout/ActionBar';
import { Button } from '../../ui/button';
import { EntityWikiMedia } from '../EntityWikiMedia';
import { WikiHeader } from '../WikiHeader';

it('fits the actual content column with or without a cover and with long labels', async () => {
  await page.viewport(1400, 900);
  function example(width: number, cover: boolean) {
    return (
      <div style={{ width }}>
        <WikiHeader
          media={
            <EntityWikiMedia
              imageUrl={
                cover
                  ? 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"/%3E'
                  : null
              }
              alt="Versammlungsort"
            />
          }
        >
          <div data-ui-identity="event">
            <div data-wiki-title className="flex flex-wrap">
              <h1>Bezirksverordnetenversammlung</h1>
              <span>Öffentlich</span>
            </div>
          </div>
          <StatsBar
            items={['Teilnehmer', 'Abonnenten', 'Wahlen', 'Anträge', 'Offene Änderungsanträge'].map(
              (label, index) => ({ value: index + 5, label })
            )}
          />
          <ActionBar>
            <Button>Abbestellen</Button>
            <Button>Veranstaltung verlassen</Button>
            <Button>Als Kandidat bewerben</Button>
          </ActionBar>
        </WikiHeader>
      </div>
    );
  }
  const { container, rerender } = render(example(1100, true));
  const summary = () => container.querySelector('[data-wiki-summary]')?.getBoundingClientRect();
  const cover = () => screen.getByRole('img').getBoundingClientRect();
  for (const width of [1100, 620, 335, 288]) {
    rerender(example(width, true));
    const title = screen.getByRole('heading').getBoundingClientRect();
    expect(cover().right).toBeLessThan(title.left);
    expect(cover().width).toBeCloseTo(cover().height, 0);
    expect(cover().width).toBeLessThanOrEqual(112);
    const metrics = container.querySelector('[data-slot=entity-metrics]')!.getBoundingClientRect();
    expect(metrics.top).toBeGreaterThan(Math.max(cover().bottom, title.bottom));
    expect(metrics.width).toBeCloseTo(width, 0);
    for (const element of container.querySelectorAll(
      'h1,button,[data-slot=entity-metrics], [data-wiki-summary]'
    )) {
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
    }
    for (const button of screen.getAllByRole('button'))
      expect(button.clientHeight).toBeGreaterThanOrEqual(42);
  }
  rerender(example(1100, false));
  expect(screen.queryByRole('img')).toBeNull();
  expect(summary()?.width).toBe(1100);
});
