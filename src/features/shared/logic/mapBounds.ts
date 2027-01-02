export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export function sameBounds(left: MapBounds, right: MapBounds) {
  const epsilon = 0.0001;
  return (
    Math.abs(left.north - right.north) < epsilon &&
    Math.abs(left.south - right.south) < epsilon &&
    Math.abs(left.east - right.east) < epsilon &&
    Math.abs(left.west - right.west) < epsilon
  );
}

export function inMapBounds(
  bounds: MapBounds,
  point?: { latitude: number; longitude: number } | null
) {
  if (!point) return false;
  const { latitude, longitude } = point;
  return (
    latitude >= bounds.south &&
    latitude <= bounds.north &&
    longitude >= bounds.west &&
    longitude <= bounds.east
  );
}
