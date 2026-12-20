import type { StyleSpecification } from "maplibre-gl";
import outline from "../data/nyc-outline.json";
import { colors } from "../theme";

// Around the mainland boroughs and the harbor islands, water included.
// Made by merging server/src/data/nyc-boundary.json into one shape.
const nycRings = outline.rings as [number, number][][];

const WORLD: [number, number][] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

const label = {
  "text-color": "#5F666D",
  "text-halo-color": colors.white,
  "text-halo-width": 1.5,
};

// A deliberately quiet map: land, water, streets and names. No shops or
// other clutter, and a mask that hides everything outside the city.
export const nycStyle: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    streets: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    outside: {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [WORLD, ...nycRings] },
      },
    },
    border: {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "MultiLineString", coordinates: nycRings },
      },
    },
    // Only the main outline, simplified: a wide blurred line turns spiky where
    // the border has many tiny corners.
    glow: {
      type: "geojson",
      tolerance: 8,
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: nycRings[0]! },
      },
    },
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": colors.land } },
    {
      id: "parks",
      type: "fill",
      source: "streets",
      "source-layer": "park",
      minzoom: 11,
      paint: { "fill-color": "#EFF6EC" },
    },
    {
      id: "water",
      type: "fill",
      source: "streets",
      "source-layer": "water",
      filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "fill-color": colors.water },
    },
    {
      id: "buildings",
      type: "fill",
      source: "streets",
      "source-layer": "building",
      minzoom: 15,
      paint: { "fill-color": "#F6F7F8" },
    },
    {
      id: "small-streets",
      type: "line",
      source: "streets",
      "source-layer": "transportation",
      minzoom: 12.5,
      filter: ["match", ["get", "class"], ["minor", "service"], true, false],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": colors.road,
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12.5, 0.5, 16, 6, 19, 28],
      },
    },
    {
      id: "main-streets",
      type: "line",
      source: "streets",
      "source-layer": "transportation",
      minzoom: 10.5,
      filter: [
        "match",
        ["get", "class"],
        ["motorway", "trunk", "primary", "secondary", "tertiary"],
        true,
        false,
      ],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#DFE2E5",
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 10.5, 0.4, 13, 2, 16, 10, 19, 40],
      },
    },
    {
      id: "street-names",
      type: "symbol",
      source: "streets",
      "source-layer": "transportation_name",
      minzoom: 14,
      layout: {
        "symbol-placement": "line",
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10, 18, 14],
      },
      paint: label,
    },
    {
      id: "place-names",
      type: "symbol",
      source: "streets",
      "source-layer": "place",
      minzoom: 10.5,
      maxzoom: 15.5,
      filter: ["match", ["get", "class"], ["suburb", "borough", "quarter", "neighbourhood"], true, false],
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 10.5, 11, 15, 14],
        "text-max-width": 7,
      },
      paint: label,
    },
    {
      id: "outside",
      type: "fill",
      source: "outside",
      paint: { "fill-color": colors.outside, "fill-antialias": false },
    },
    {
      id: "border-glow",
      type: "line",
      source: "glow",
      layout: { "line-join": "round" },
      paint: {
        "line-color": colors.yellow,
        "line-width": 22,
        "line-blur": 20,
        "line-opacity": 0.4,
      },
    },
    {
      id: "border",
      type: "line",
      source: "border",
      layout: { "line-join": "round" },
      paint: { "line-color": "#E0AE00", "line-width": 1.2 },
    },
  ],
};
