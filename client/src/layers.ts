import type { LayerKind } from "./api";

export interface LayerConfig {
  kind: LayerKind;
  label: string;
  color: string;
  minZoom: number; // Dense layers only appear once the map is zoomed in this far
  shape: "point" | "line";
}

// In drawing order: later layers are on top. Red, yellow and gray are taken by
// the parking signs, so no layer uses them.
export const LAYERS: LayerConfig[] = [
  { kind: "BUS_LANE", label: "Bus lanes", color: "#A23B8F", minZoom: 12, shape: "line" },
  { kind: "STREET_CLOSURE", label: "Closures", color: "#8A4B14", minZoom: 10, shape: "line" },
  { kind: "METER_RATE", label: "Meter rates", color: "#2E7D4F", minZoom: 15, shape: "line" },
  { kind: "HYDRANT", label: "Hydrants", color: "#6C4BC1", minZoom: 16, shape: "point" },
  { kind: "PARKING_METER", label: "Meters", color: "#2E7D4F", minZoom: 15, shape: "point" },
  { kind: "BUS_STOP", label: "Bus stops", color: "#1769C2", minZoom: 14.5, shape: "point" },
  { kind: "CARSHARE_SPACE", label: "Carshare", color: "#E07BB0", minZoom: 11, shape: "point" },
  { kind: "LINKNYC_KIOSK", label: "Wi-Fi", color: "#00A3AD", minZoom: 12.5, shape: "point" },
  { kind: "RESTROOM", label: "Restrooms", color: "#3B4A9C", minZoom: 11, shape: "point" },
  { kind: "EV_CHARGER", label: "EV charging", color: "#7CC242", minZoom: 10, shape: "point" },
  { kind: "SUBWAY_ENTRANCE", label: "Subway entrances", color: "#3A3F45", minZoom: 15, shape: "point" },
  { kind: "SUBWAY_STATION", label: "Subway", color: "#111111", minZoom: 11, shape: "point" },
];

export const SIGNS_MIN_ZOOM = 15.5;
