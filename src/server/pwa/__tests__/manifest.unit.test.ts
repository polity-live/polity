import { H3 } from 'nitro/h3';
import { describe, expect, it } from 'vitest';
import manifestHandler from '../manifest';

describe('PWA manifest handler', () => {
  it('serves localized manifests with the same app identity for native browser requests', async () => {
    const app = new H3().get('/api/pwa/manifest', manifestHandler);
    const origin = 'https://preview.polity.test';
    const id = `${origin}/`;

    for (const lang of ['en', 'de']) {
      const response = await app.request(`${origin}/api/pwa/manifest?lang=${lang}`, {
        headers: { 'Sec-Fetch-Dest': 'manifest' },
      });

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/manifest+json; charset=utf-8');
      expect(await response.json()).toMatchObject({
        lang,
        id: '/',
        scope: '/',
        related_applications: [
          { platform: 'webapp', url: '/api/pwa/manifest?lang=en', id },
          { platform: 'webapp', url: '/api/pwa/manifest?lang=de', id },
          { platform: 'webapp', url: `/manifest.${lang}.json`, id },
        ],
      });
    }
  });
});
