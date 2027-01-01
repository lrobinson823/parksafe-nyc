import type { FeatureCollection } from "geojson";
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { fetchLayer, fetchCurbs, type Box, type FindInfo, type LayerKind, type Point } from "../api";
import { LAYER_ICONS, PARKING_ICON } from "../icons";
import { LAYERS, RULES_MIN_ZOOM, type LayerConfig } from "../layers";
import { colors } from "../theme";
import { addBadge } from "./badge";
import { nycStyle } from "./style";
import type { NycMapProps } from "./types";

setWorkerUrl("/maplibre-gl-worker.js"); // See scripts/copy-map-worker.mjs

const NYC_BOUNDS: [number, number, number, number] = [-74.27, 40.48, -73.69, 40.93];
// Room around the city, so the edges can be centered on screen. Tall enough for
// a phone to show the whole city: the map never zooms out past these limits.
const PAN_LIMITS: [number, number, number, number] = [-74.75, 39.95, -73.2, 41.45];
const MIN_ZOOM = 8.5;
const CURBS = "CURBS";
const SELECTED_CURB = "SELECTED_CURB";
const RADIUS = "RADIUS";
const SPOTS = "SPOTS";
const FINDS = "FINDS";
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };
const REFRESH_MS = 60_000; // Rules turn active and inactive as time passes
const FIND_TAP_RADIUS = 8; // Thin lines in the city view are hard to hit
const TAP_RADIUS = 2; // Pixels around a tap. Small, so curbs next to a badge stay easy to tap

// Lines get a badge in the middle that says what they are
const badgesOf = (kind: LayerKind) => `${kind}-badges`;

// The map layers that draw each kind of data
const getMapLayers = ({ kind, shape }: LayerConfig): string[] =>
  ({ point: [kind], line: [kind, badgesOf(kind)], badge: [badgesOf(kind)] })[shape];
const TAPPABLE = LAYERS.flatMap(getMapLayers);

// Creates an empty source and its drawing layer for every kind of data
function addDataLayers(map: MapLibreMap) {
  for (const { kind, color, minZoom, shape } of LAYERS) {
    map.addSource(kind, { type: "geojson", data: EMPTY });
    addBadge(map, kind, LAYER_ICONS[kind], color);
    if (shape === "line") {
      map.addLayer({
        id: kind,
        type: "line",
        source: kind,
        minzoom: minZoom,
        layout: { "line-cap": "round" },
        paint: {
          "line-color": color,
          "line-opacity": 0.75,
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 17, 5],
        },
      });
    } else if (shape === "point") {
      map.addLayer({
        id: kind,
        type: "symbol",
        source: kind,
        minzoom: minZoom,
        layout: {
          "icon-image": kind,
          "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.5, 14, 0.7, 17, 1],
          "icon-allow-overlap": true, // Never hide a hydrant because a meter is close
          "icon-ignore-placement": true,
        },
      });
    }
  }

  map.addLayer({
    id: "subway-names",
    type: "symbol",
    source: "SUBWAY_STATION",
    minzoom: 14.5,
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 11,
      "text-offset": [0, 1.3],
      "text-anchor": "top",
    },
    paint: { "text-color": colors.black, "text-halo-color": colors.white, "text-halo-width": 1.5 },
  });

  // Curbs go below the dots. The selected one gets a black edge around it.
  map.addSource(SELECTED_CURB, { type: "geojson", data: EMPTY });
  map.addLayer(
    {
      id: SELECTED_CURB,
      type: "line",
      source: SELECTED_CURB,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": colors.black,
        "line-width": ["interpolate", ["linear"], ["zoom"], 15, 7, 18, 16],
      },
    },
    "HYDRANT",
  );
  map.addSource(CURBS, { type: "geojson", data: EMPTY });
  map.addLayer(
    {
      id: CURBS,
      type: "line",
      source: CURBS,
      minzoom: RULES_MIN_ZOOM,
      layout: {
        "line-join": "round",
        // Draw the strictest on top where lines cross
        "line-sort-key": ["match", ["get", "status"], "restricted", 3, "unknown", 2, "paid", 1, 0],
      },
      paint: {
        "line-color": [
          "match",
          ["get", "status"],
          "restricted",
          colors.restricted,
          "paid",
          colors.paid,
          "unknown",
          colors.unknown,
          colors.inactive,
        ],
        // Fainter where the signs at both ends don't agree
        "line-opacity": ["case", ["get", "confirmed"], 1, 0.55],
        "line-width": ["interpolate", ["linear"], ["zoom"], 15, 2.5, 18, 8],
      },
    },
    "HYDRANT",
  );
}

// Above the curbs, so the curbs don't cover them
function addLineBadges(map: MapLibreMap) {
  for (const { kind, minZoom, shape } of LAYERS) {
    if (shape === "point") continue;
    map.addLayer(
      {
        id: badgesOf(kind),
        type: "symbol",
        source: kind,
        minzoom: Math.max(minZoom, 14),
        layout: {
          "symbol-placement": "line-center",
          "icon-image": kind,
          "icon-size": 0.75,
          "icon-rotation-alignment": "viewport",
        },
      },
      "HYDRANT",
    );
  }
}

// The walking distance goes below the curbs, and the suggestions above them
function addSearchLayers(map: MapLibreMap) {
  map.addSource(RADIUS, { type: "geojson", data: EMPTY });
  map.addLayer(
    {
      id: RADIUS,
      type: "line",
      source: RADIUS,
      paint: { "line-color": colors.black, "line-width": 2, "line-dasharray": [2, 2] },
    },
    SELECTED_CURB,
  );
  map.addSource(FINDS, { type: "geojson", data: EMPTY });
  map.addLayer(
    {
      id: FINDS,
      type: "line",
      source: FINDS,
      layout: { "line-join": "round" },
      paint: {
        "line-color": colors.found,
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.6, 12, 1.5, 15, 4, 18, 9],
      },
    },
    "HYDRANT",
  );
  addBadge(map, SPOTS, PARKING_ICON, colors.yellow, colors.black);
  map.addSource(SPOTS, { type: "geojson", data: EMPTY });
  map.addLayer({
    id: SPOTS,
    type: "symbol",
    source: SPOTS,
    layout: {
      "icon-image": SPOTS,
      "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 16, 0.9],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
  });
}

const CIRCLE_CORNERS = 72;
const FEET_PER_DEGREE = 364_567; // Of latitude

function getCircle({ latitude, longitude }: Point, feet: number): [number, number][] {
  const height = feet / FEET_PER_DEGREE;
  const width = height / Math.cos((latitude * Math.PI) / 180);
  return Array.from({ length: CIRCLE_CORNERS + 1 }, (_, i) => {
    const angle = (2 * Math.PI * i) / CIRCLE_CORNERS;
    return [longitude + width * Math.cos(angle), latitude + height * Math.sin(angle)];
  });
}

// The visible area plus a margin, so short moves don't show empty edges
function getBox(map: MapLibreMap): Box {
  const bounds = map.getBounds();
  const dx = (bounds.getEast() - bounds.getWest()) * 0.1;
  const dy = (bounds.getNorth() - bounds.getSouth()) * 0.1;
  return {
    west: bounds.getWest() - dx,
    south: bounds.getSouth() - dy,
    east: bounds.getEast() + dx,
    north: bounds.getNorth() + dy,
  };
}

// MapLibre can turn nested properties into JSON text
function parseProperty(value: unknown) {
  return typeof value === "string" ? JSON.parse(value) : value;
}

export function NycMap(props: NycMapProps) {
  const { visibleLayers, showRules, hiddenStatuses, plan, selectedPoint, selectedLine, focus } = props;
  const { destination, radiusFeet, spots, finds, findFilter } = props;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);

  const handleMove = useEffectEvent((target: MapLibreMap) => {
    const { lat, lng } = target.getCenter();
    props.onMove(target.getZoom(), { latitude: lat, longitude: lng });
  });
  const handleLoadError = useEffectEvent((failed: boolean) => props.onLoadError(failed));
  const handleClick = useEffectEvent((target: MapLibreMap, x: number, y: number) => {
    const [feature] = target.queryRenderedFeatures(
      [
        [x - TAP_RADIUS, y - TAP_RADIUS],
        [x + TAP_RADIUS, y + TAP_RADIUS],
      ],
      { layers: [SPOTS, ...TAPPABLE] },
    );
    if (feature?.source === SPOTS) {
      const { latitude, longitude } = feature.properties;
      props.onSelectPoint({ latitude, longitude });
      return;
    }
    if (feature) {
      const { name, details } = feature.properties;
      // A marker's own spot; for lines like bus lanes, where it was tapped
      const tapped = target.unproject([x, y]);
      const [longitude, latitude] =
        feature.geometry.type === "Point" ? feature.geometry.coordinates : [tapped.lng, tapped.lat];
      props.onSelectPlace({
        kind: feature.source as LayerKind,
        name: String(name),
        details: parseProperty(details) ?? {},
        point: { latitude, longitude },
      });
      return;
    }
    const { lat, lng } = target.unproject([x, y]);
    const [find] = target.queryRenderedFeatures(
      [
        [x - FIND_TAP_RADIUS, y - FIND_TAP_RADIUS],
        [x + FIND_TAP_RADIUS, y + FIND_TAP_RADIUS],
      ],
      { layers: [FINDS] },
    );
    if (find) {
      const { latitude, longitude, sides, swaps } = find.properties;
      const info: FindInfo = { sides: parseProperty(sides), swaps: parseProperty(swaps) };
      // From far away a tap is too inexact, so go to the middle of that curb
      const isFar = target.getZoom() < RULES_MIN_ZOOM;
      props.onSelectPoint(isFar ? { latitude, longitude } : { latitude: lat, longitude: lng }, info);
      return;
    }
    props.onSelectPoint({ latitude: lat, longitude: lng });
  });

  useEffect(() => {
    const newMap = new MapLibreMap({
      container: container.current!,
      style: nycStyle,
      bounds: NYC_BOUNDS,
      fitBoundsOptions: { padding: 24 },
      maxBounds: PAN_LIMITS,
      minZoom: MIN_ZOOM,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: {
        compact: true,
        customAttribution: "NYC Open Data | Places: Overture Maps Foundation, Foursquare",
      },
    });
    newMap.touchZoomRotate.disableRotation();
    newMap.on("load", () => {
      addDataLayers(newMap);
      addLineBadges(newMap);
      addSearchLayers(newMap);
      // The credit starts open and covers the legend on phones. This folds it
      // into its info button.
      container.current
        ?.querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
      setMap(newMap);
      handleMove(newMap);
    });
    newMap.on("moveend", () => handleMove(newMap));
    newMap.on("click", ({ point }) => handleClick(newMap, point.x, point.y));
    return () => newMap.remove();
  }, []);

  // Load what's on screen, again after every move and every minute
  useEffect(() => {
    if (!map) return;
    let request = new AbortController();

    async function load(id: string, visible: boolean, fetchData: () => Promise<FeatureCollection>) {
      if (visible) {
        const { signal } = request;
        const data = await fetchData();
        if (!signal.aborted) map!.getSource<GeoJSONSource>(id)?.setData(data);
      }
    }

    async function loadAll() {
      request.abort(); // The map moved on, so older answers no longer matter
      request = new AbortController();
      const { signal } = request;
      const zoom = map!.getZoom();
      const box = getBox(map!);
      const results = await Promise.allSettled([
        load(CURBS, showRules && zoom >= RULES_MIN_ZOOM, () => fetchCurbs(box, plan, signal)),
        ...LAYERS.map(({ kind, minZoom }) =>
          load(kind, visibleLayers.has(kind) && zoom >= minZoom, () => fetchLayer(kind, box, plan, signal)),
        ),
      ]);
      if (!signal.aborted) handleLoadError(results.some(({ status }) => status === "rejected"));
    }

    const setVisible = (id: string, visible: boolean) =>
      map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    for (const layer of LAYERS) {
      for (const id of getMapLayers(layer)) setVisible(id, visibleLayers.has(layer.kind));
    }
    setVisible("subway-names", visibleLayers.has("SUBWAY_STATION"));
    setVisible(CURBS, showRules);
    void loadAll();
    map.on("moveend", loadAll);
    const timer = setInterval(loadAll, REFRESH_MS);
    return () => {
      request.abort();
      map.off("moveend", loadAll);
      clearInterval(timer);
    };
  }, [map, visibleLayers, showRules, plan]);

  useEffect(() => {
    map?.setFilter(CURBS, ["!", ["in", ["get", "status"], ["literal", [...hiddenStatuses]]]]);
  }, [map, hiddenStatuses]);

  useEffect(() => {
    if (!map || !selectedPoint) return;
    const marker = new Marker({ color: colors.black })
      .setLngLat([selectedPoint.longitude, selectedPoint.latitude])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, selectedPoint]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(SELECTED_CURB)?.setData(
      selectedLine
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: selectedLine } }
        : EMPTY,
    );
  }, [map, selectedLine]);

  useEffect(() => {
    if (!map || !destination) return;
    const marker = new Marker({ color: colors.restricted })
      .setLngLat([destination.longitude, destination.latitude])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, destination]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(RADIUS)?.setData(
      destination
        ? {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: getCircle(destination, radiusFeet) },
          }
        : EMPTY,
    );
  }, [map, destination, radiusFeet]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(SPOTS)?.setData({
      type: "FeatureCollection",
      features: spots.map(({ point }) => ({
        type: "Feature",
        properties: point,
        geometry: { type: "Point", coordinates: [point.longitude, point.latitude] },
      })),
    });
  }, [map, spots]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(FINDS)?.setData(finds ?? EMPTY);
  }, [map, finds]);

  useEffect(() => {
    map?.setFilter(FINDS, findFilter === null ? null : ["in", findFilter, ["get", "when"]]);
  }, [map, findFilter]);

  useEffect(() => {
    if (!map || !focus) return;
    map.flyTo({
      center: [focus.longitude, focus.latitude],
      zoom: focus.zoom,
      offset: [0, focus.raised ? -map.getContainer().clientHeight * 0.2 : 0],
    });
  }, [map, focus]);

  // "isolate" keeps the map's own buttons below our panels
  return <div ref={container} style={{ position: "absolute", inset: 0, isolation: "isolate" }} />;
}
