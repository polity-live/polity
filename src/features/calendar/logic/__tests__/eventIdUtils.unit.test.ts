import { describe, expect, it } from 'vitest';

import { getBaseEventId, resolveEventRouteId } from '../eventIdUtils';

const eventId = 'a2fcc138-cf2d-4174-a2c4-131437a54734';

describe('getBaseEventId', () => {
  it('returns plain event ids unchanged', () => {
    expect(getBaseEventId('123e4567-e89b-12d3-a456-426614174000')).toBe(
      '123e4567-e89b-12d3-a456-426614174000'
    );
  });

  it('extracts the base id from rrule recurring instances', () => {
    expect(getBaseEventId('123e4567-e89b-12d3-a456-426614174000_rrule_5')).toBe(
      '123e4567-e89b-12d3-a456-426614174000'
    );
  });
});

describe('resolveEventRouteId', () => {
  it.each([eventId, `${eventId}_rrule_1`, `${eventId}_rrule_23`])(
    'resolves %s to the stored event ID',
    routeId => expect(resolveEventRouteId(routeId)).toBe(eventId)
  );

  it.each([
    undefined,
    'not-an-event',
    'not-an-event_rrule_1',
    `${eventId}_rrule_`,
    `${eventId}_rrule_-1`,
    `${eventId}_rrule_1_rrule_2`,
  ])('rejects invalid route ID %s', routeId => {
    expect(resolveEventRouteId(routeId)).toBeUndefined();
  });
});
