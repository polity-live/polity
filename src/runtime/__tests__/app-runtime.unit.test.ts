import { describe, expect, it } from 'vitest';
import { shouldUsePublicRuntime } from '../app-runtime';

describe('shouldUsePublicRuntime', () => {
  it('bypasses the connected runtime for anonymous visits to the public root', () => {
    expect(shouldUsePublicRuntime('/', false)).toBe(true);
  });

  it('switches authenticated root visits to the connected runtime', () => {
    expect(shouldUsePublicRuntime('/', true)).toBe(false);
  });

  it('only bypasses the connected runtime for anonymous documentation visits', () => {
    expect(shouldUsePublicRuntime('/docs', false)).toBe(true);
    expect(shouldUsePublicRuntime('/docs/guides/groups', false)).toBe(true);
    expect(shouldUsePublicRuntime('/docs/guides/groups', true)).toBe(false);
    expect(shouldUsePublicRuntime('/docs-preview', false)).toBe(false);
  });

  it('keeps guest entity and session-dependent authentication routes connected', () => {
    expect(shouldUsePublicRuntime('/group/public-group', false)).toBe(false);
    expect(shouldUsePublicRuntime('/event/public-event', false)).toBe(false);
    expect(shouldUsePublicRuntime('/amendment/public-amendment', false)).toBe(false);
    expect(shouldUsePublicRuntime('/auth/reset-password', false)).toBe(false);
    expect(shouldUsePublicRuntime('/auth/callback', false)).toBe(false);
  });

  it.each(['/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/auth/verify'])(
    'opens %s without loading Zero for an anonymous visitor',
    pathname => {
      expect(shouldUsePublicRuntime(pathname, false)).toBe(true);
      expect(shouldUsePublicRuntime(pathname, true)).toBe(false);
    }
  );
});
