import type { CurbStatus, FindInfo, Finds, LayerKind, Place, Point, Spot } from "../api";
import type { Plan } from "../plan";

export interface Focus extends Point {
  zoom: number;
  raised: boolean; // Place the point above the middle, clear of a bottom panel
}

export interface NycMapProps {
  visibleLayers: ReadonlySet<LayerKind>;
  showRules: boolean;
  hiddenStatuses: ReadonlySet<CurbStatus>; // Curbs to leave out
  plan: Plan | null; // Show the rules for this time. null = now
  selectedLine: [number, number][] | null; // The curb the panel is about
  selectedPoint: Point | null;
  destination: Point | null;
  radiusFeet: number; // Drawn around the destination
  spots: Spot[]; // Suggestions, shown as yellow P badges
  finds: Finds | null; // Curbs to highlight in the whole city
  findFilter: string | null; // Only those whose `when` contains this
  focus: Focus | null; // Set to a new object to move the map there
  onSelectPoint: (point: Point, find?: FindInfo) => void;
  onSelectPlace: (place: Place) => void;
  onMove: (zoom: number, center: Point) => void;
  onLoadError: (failed: boolean) => void;
}
