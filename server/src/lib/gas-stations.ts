import { compact } from "./compact";
import { dropRepeats, fetchOverturePlaces, type OverturePlace } from "./overture";
import type { PlaceRecord } from "./places";

// Listings this close together are one station, even under different names
const SAME_STATION_FEET = 150;

export function toGasStation(place: OverturePlace): PlaceRecord {
  return {
    kind: "GAS_STATION",
    sourceId: place.id,
    name: place.name,
    details: compact({ brand: place.brand, address: place.address, phone: place.phone }),
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

export async function fetchGasStations(): Promise<PlaceRecord[]> {
  const places = await fetchOverturePlaces("basic_category = 'gas_station'");
  return dropRepeats(places, SAME_STATION_FEET, () => "station").map(toGasStation);
}
