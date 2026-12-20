import type { FeatureCollection } from "geojson";
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { fetchLayer, fetchPoles, type Box, type LayerKind } from "../api";
import { LAYERS, SIGNS_MIN_ZOOM } from "../layers";
import { colors } from "../theme";
import { nycStyle } from "./style";
import type { NycMapProps } from "./types";

setWorkerUrl("/maplibre-gl-worker.js"); // See scripts/copy-map-worker.mjs

const NYC_BOUNDS: [number, number, number, number] = [-74.27, 40.48, -73.69, 40.93];
// Room around the city, so the edges can be centered on screen. Tall enough for
// a phone to show the whole city: the map never zooms out past these limits.
const PAN_LIMITS: [number, number, number, number] = [-74.75, 39.95, -73.2, 41.45];
const MIN_ZOOM = 8.5;
const SIGNS = "SIGNS";
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };
const REFRESH_MS = 60_000; // Signs turn active and inactive as time passes
const TAP_RADIUS = 8; // Pixels. Makes small dots easier to hit

// Creates an empty source and its drawing layer for every kind of data
function addDataLayers(map: MapLibreMap) {
  for (const { kind, color, minZoom, shape } of LAYERS) {
    map.addSource(kind, { type: "geojson", data: EMPTY });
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
    } else {
      map.addLayer({
        id: kind,
        type: "circle",
        source: kind,
        minzoom: minZoom,
        paint: {
          "circle-color": color,
          "circle-stroke-color": colors.white,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0.75, 16, 2],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.5, 16, 7],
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
      "text-offset": [0, 1],
      "text-anchor": "top",
    },
    paint: { "text-color": colors.black, "text-halo-color": colors.white, "text-halo-width": 1.5 },
  });

  map.addSource(SIGNS, { type: "geojson", data: EMPTY });
  map.addLayer(
    {
      id: SIGNS,
      type: "circle",
      source: SIGNS,
      minzoom: SIGNS_MIN_ZOOM,
      layout: {
        // Draw the strictest on top where dots overlap
        "circle-sort-key": ["match", ["get", "status"], "restricted", 3, "unknown", 2, "paid", 1, 0],
      },
      paint: {
        "circle-color": [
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
        "circle-stroke-color": ["match", ["get", "status"], "unknown", colors.black, colors.white],
        "circle-stroke-width": 1.5,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 15.5, 3, 18, 7],
      },
    },
    "HYDRANT",
  );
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

export function NycMap(props: NycMapProps) {
  const { visibleLayers, showSigns, selectedPoint, focus } = props;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);

  const handleZoom = useEffectEvent((zoom: number) => props.onZoomChange(zoom));
  const handleLoadError = useEffectEvent((failed: boolean) => props.onLoadError(failed));
  const handleClick = useEffectEvent((target: MapLibreMap, x: number, y: number) => {
    const [feature] = target.queryRenderedFeatures(
      [
        [x - TAP_RADIUS, y - TAP_RADIUS],
        [x + TAP_RADIUS, y + TAP_RADIUS],
      ],
      { layers: LAYERS.map(({ kind }) => kind) },
    );
    if (feature) {
      // MapLibre turns nested properties into JSON text
      const { name, details } = feature.properties;
      props.onSelectPlace({
        kind: feature.layer.id as LayerKind,
        name: String(name),
        details: typeof details === "string" ? JSON.parse(details) : (details ?? {}),
      });
      return;
    }
    const { lat, lng } = target.unproject([x, y]);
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
      attributionControl: { compact: true },
    });
    newMap.touchZoomRotate.disableRotation();
    newMap.on("load", () => {
      addDataLayers(newMap);
      // The credit starts open and covers the legend on phones. This folds it
      // into its info button.
      container.current
        ?.querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
      setMap(newMap);
      handleZoom(newMap.getZoom());
    });
    newMap.on("zoomend", () => handleZoom(newMap.getZoom()));
    newMap.on("click", ({ point }) => handleClick(newMap, point.x, point.y));
    return () => newMap.remove();
  }, []);

  // Load what's on screen, again after every move and every minute
  useEffect(() => {
    if (!map) return;
    let request = new AbortController();

    async function load(id: string, visible: boolean, fetchData: () => Promise<FeatureCollection>) {
      map!.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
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
        load(SIGNS, showSigns && zoom >= SIGNS_MIN_ZOOM, () => fetchPoles(box, signal)),
        ...LAYERS.map(({ kind, minZoom }) =>
          load(kind, visibleLayers.has(kind) && zoom >= minZoom, () => fetchLayer(kind, box, signal)),
        ),
      ]);
      if (!signal.aborted) handleLoadError(results.some(({ status }) => status === "rejected"));
    }

    const showSubway = visibleLayers.has("SUBWAY_STATION");
    map.setLayoutProperty("subway-names", "visibility", showSubway ? "visible" : "none");
    void loadAll();
    map.on("moveend", loadAll);
    const timer = setInterval(loadAll, REFRESH_MS);
    return () => {
      request.abort();
      map.off("moveend", loadAll);
      clearInterval(timer);
    };
  }, [map, visibleLayers, showSigns]);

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
