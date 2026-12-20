import type { CurbStatus, LayerKind, Place, Point } from "../api";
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
  focus: Focus | null; // Set to a new object to move the map there
  onSelectPoint: (point: Point) => void;
  onSelectPlace: (place: Place) => void;
  onZoomChange: (zoom: number) => void;
  onLoadError: (failed: boolean) => void;
}
