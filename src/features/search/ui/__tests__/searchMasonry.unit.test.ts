import { describe, expect, it } from 'vitest';
import { searchLaneWeight, searchCoverStyle } from '../../logic/masonryPresentation';
import type { SearchDocument } from '../../types/search-document.types';
describe('masonry proportions', () => {
  it('keeps phones full width and gives wide searches a prominent middle lane', () => {
    expect(searchLaneWeight(0, 1)).toBe(1);
    expect(searchLaneWeight(1, 3)).toBeGreaterThan(searchLaneWeight(2, 3));
    expect(searchLaneWeight(0, 2)).toBeLessThan(searchLaneWeight(1, 3));
  });
  it('uses only suitable covers and leaves native media and avatars alone', () => {
    const row = { entity_type: 'group', image_url: '/demo/garden.svg' } as SearchDocument;
    expect(searchCoverStyle(row)).toEqual({ '--result-cover': 'url("/demo/garden.svg")' });
    expect(searchCoverStyle({ ...row, entity_type: 'user' })).toBeUndefined();
    expect(searchCoverStyle({ ...row, image_url: 'javascript:alert(1)' })).toBeUndefined();
    expect(searchCoverStyle({ ...row, image_url: '//example.org/file' })).toBeUndefined();
    expect(
      searchCoverStyle({ ...row, entity_id: 'local', image_url: 'https://example.org/cover.svg' })
    ).toMatchObject({ '--result-cover-fallback': expect.stringContaining('/demo/covers/') });
    expect(searchCoverStyle(null)).toBeUndefined();
  });
});
