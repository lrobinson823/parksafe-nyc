import proj4 from "proj4";

// NYC publishes sign positions in EPSG:2263 (New York State Plane, Long Island
// zone): a flat grid measured in US survey feet. Maps and GPS use
// latitude/longitude (WGS84), so every point has to be converted.
const NY_STATE_PLANE =
  "+proj=lcc +lat_0=40.1666666666667 +lon_0=-74 +lat_1=41.0333333333333 " +
  "+lat_2=40.6666666666667 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs";

const converter = proj4(NY_STATE_PLANE, "WGS84");

export interface LatLng {
  latitude: number;
  longitude: number;
}

// Returns null for a point outside NYC, which means bad source data. A rough
// box is enough to catch that. For the real border, see boundary.ts.
export function statePlaneToLatLng(x: number, y: number): LatLng | null {
  // proj4 uses x/y order, so longitude comes first.
  const [longitude, latitude] = converter.forward([x, y]) as [number, number];
  const nearNyc =
    latitude > 40.47 && latitude < 40.93 && longitude > -74.27 && longitude < -73.68;
  return nearNyc ? { latitude, longitude } : null;
}
