import { expect, it } from "vitest";
import { toBusStops, toLinkKiosk, toMeter, toStation } from "./places";

const point = { latitude: 40.75, longitude: -73.98 };

it("merges a bus stop's routes into one place", () => {
  const stop = { stop_id: "1", stop_name: "5 AV/W 35 ST", ...point };
  const places = toBusStops([
    { ...stop, route_id: "M5" },
    { ...stop, route_id: "M2" },
    { ...stop, route_id: "M5" },
    { ...stop, stop_id: "2", route_id: "M5" },
  ]);
  expect(places.map((place) => [place.sourceId, place.details])).toEqual([
    ["1", { routes: ["M2", "M5"] }],
    ["2", { routes: ["M5"] }],
  ]);
});

it("splits a station's routes and reads its accessibility", () => {
  const station = toStation({
    station_id: "1",
    stop_name: "Astoria-Ditmars Blvd",
    daytime_routes: "N W",
    ada: "0",
    gtfs_latitude: 40.775,
    gtfs_longitude: -73.912,
  });
  expect(station.details).toEqual({ routes: ["N", "W"], accessibility: "none" });
});

it("leaves out meter fields the source didn't fill in", () => {
  const meter = toMeter({
    objectid: "1",
    meter_hours: "2HR Pas Mon-Sat 0830-1900",
    facility: "ON Street",
    lat: 40.75,
    long: -73.98,
  });
  expect(meter.name).toBe("Parking meter");
  expect(meter.details).toEqual({ hours: "2HR Pas Mon-Sat 0830-1900", facility: "on street" });
});

it("recognizes 5G kiosks", () => {
  const kiosk = { link_site_id: "1", ...point };
  expect(toLinkKiosk({ ...kiosk, planned_kiosk_type: "Link5G_Ad" }).details.is5G).toBe(true);
  expect(toLinkKiosk({ ...kiosk, planned_kiosk_type: "LINK1.0" }).details.is5G).toBe(false);
});
