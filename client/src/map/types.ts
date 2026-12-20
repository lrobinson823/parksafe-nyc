import type { LayerKind, Place, Point } from "../api";

export interface Focus extends Point {
  zoom: number;
  raised: boolean; // Place the point above the middle, clear of a bottom panel
}

export interface NycMapProps {
  visibleLayers: ReadonlySet<LayerKind>;
  showSigns: boolean;
  selectedPoint: Point | null;
  focus: Focus | null; // Set to a new object to move the map there
  onSelectPoint: (point: Point) => void;
  onSelectPlace: (place: Place) => void;
  onZoomChange: (zoom: number) => void;
  onLoadError: (failed: boolean) => void;
}
