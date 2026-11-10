export interface LatLngLike {
  lat: number;
  lng: number;
}

/** South-west / north-east corners of a box around `c` that contains a circle of `radiusM` metres. */
export function radiusBounds(c: LatLngLike, radiusM: number): [[number, number], [number, number]] {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((c.lat * Math.PI) / 180));
  return [
    [c.lat - dLat, c.lng - dLng],
    [c.lat + dLat, c.lng + dLng],
  ];
}
