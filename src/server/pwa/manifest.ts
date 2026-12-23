import { defineHandler } from 'nitro/h3';
import germanManifest from '../../../public/manifest.de.json';
import englishManifest from '../../../public/manifest.en.json';

export default defineHandler(event => {
  const manifest = event.url.searchParams.get('lang') === 'de' ? germanManifest : englishManifest;
  const id = new URL(manifest.id, event.url).href;
  const relatedApplications = [
    '/api/pwa/manifest?lang=en',
    '/api/pwa/manifest?lang=de',
    `/manifest.${manifest.lang}.json`,
  ].map(url => ({ platform: 'webapp', url, id }));

  return Response.json(
    { ...manifest, related_applications: relatedApplications },
    { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } }
  );
});
