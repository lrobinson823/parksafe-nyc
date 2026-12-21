import type { Map as MapLibreMap } from "maplibre-gl";
import { ICON_SIZE } from "../icons";
import { colors } from "../theme";

const SIZE = 28; // Pixels on screen, with the white edge
const EDGE = 2;
const SHARPNESS = 3; // Drawn larger, so it stays sharp on phone screens

// Draws a picture (white, unless told otherwise) on a colored circle, and gives it to the map
export function addBadge(
  map: MapLibreMap,
  name: string,
  shape: string,
  color: string,
  pictureColor = colors.white,
): void {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE * SHARPNESS;
  const context = canvas.getContext("2d")!;
  context.scale(SHARPNESS, SHARPNESS);
  for (const [fill, radius] of [
    [colors.white, SIZE / 2],
    [color, SIZE / 2 - EDGE],
  ] as const) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(SIZE / 2, SIZE / 2, radius, 0, 2 * Math.PI);
    context.fill();
  }
  const iconSize = (SIZE - 2 * EDGE) * 0.62;
  context.translate((SIZE - iconSize) / 2, (SIZE - iconSize) / 2);
  context.scale(iconSize / ICON_SIZE, iconSize / ICON_SIZE);
  context.fillStyle = pictureColor;
  context.fill(new Path2D(shape));
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  map.addImage(name, pixels, { pixelRatio: SHARPNESS });
}
