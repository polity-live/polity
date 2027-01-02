import { expect, it } from 'vitest';
import { contrastRatio } from '@/features/shared/appearance-theme/contract';
import { APP_SURFACES, POLITY_THEME } from '@/features/shared/appearance-theme/presets';
import { paintIntroWash } from '../event-intro-renderer';
import { activePalette, createThemeSnapshot } from '../theme';

it.each([POLITY_THEME, ...APP_SURFACES])(
  'keeps portrait cover text legible on moving footage in $slug',
  definition => {
    const canvas = document.createElement('canvas');
    canvas.width = 108;
    canvas.height = 192;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const mode of ['light', 'dark'] as const) {
      const theme = createThemeSnapshot(definition, mode);
      const { foreground } = activePalette(theme);
      for (const scene of [
        undefined,
        'architecture',
        'democracy-illustrated',
        'democracy-sculptural',
      ] as const) {
        ctx.fillStyle = mode === 'light' ? '#000000' : '#ffffff';
        ctx.fillRect(0, 0, 108, 192);
        paintIntroWash(ctx, 108, 192, theme, scene);
        // Extremes of the location line, then the countdown and its final digit.
        for (const [x, y] of [
          [7, 104],
          [100, 120],
          [7, 142],
          [57, 161],
        ]) {
          const pixel = ctx.getImageData(x, y, 1, 1).data;
          const hex =
            '#' + Array.from(pixel.slice(0, 3), c => c.toString(16).padStart(2, '0')).join('');
          expect(
            contrastRatio(hex, foreground),
            [scene, mode, x, y].join(' ')
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  }
);
