import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { fetchNearby, type LayerKind, type Point } from "./src/api";
import { InfoPanel, type Selection } from "./src/components/InfoPanel";
import { LayerBar } from "./src/components/LayerBar";
import { SIGNS_MIN_ZOOM } from "./src/layers";
import { NycMap } from "./src/map/NycMap";
import type { Focus } from "./src/map/types";
import { colors } from "./src/theme";

const WIDE_SCREEN = 760; // The panel moves from the bottom to the side
const STREET_ZOOM = 17;

const LEGEND = [
  { label: "Restricted now", color: colors.restricted, border: colors.restricted },
  { label: "Meter or time limit", color: colors.paid, border: colors.paid },
  { label: "Not in effect now", color: colors.inactive, border: colors.inactive },
  { label: "Check the sign", color: colors.unknown, border: colors.black },
];

export default function App() {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_SCREEN;
  const [visibleLayers, setVisibleLayers] = useState<ReadonlySet<LayerKind>>(
    new Set<LayerKind>(["SUBWAY_STATION", "HYDRANT"]),
  );
  const [showSigns, setShowSigns] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<Point | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const nearbyRequest = useRef<AbortController | null>(null);

  function toggleLayer(kind: LayerKind) {
    const next = new Set(visibleLayers);
    if (!next.delete(kind)) next.add(kind);
    setVisibleLayers(next);
  }

  function clearSelection() {
    nearbyRequest.current?.abort();
    setSelection(null);
    setSelectedPoint(null);
  }

  async function selectPoint(point: Point) {
    nearbyRequest.current?.abort(); // Only the latest tap counts
    const request = new AbortController();
    nearbyRequest.current = request;
    setMessage(null);
    setSelectedPoint(point);
    setSelection({ type: "loading" });
    try {
      const nearby = await fetchNearby(point, request.signal);
      setSelection({ type: "nearby", nearby });
      return nearby.insideNyc;
    } catch {
      if (!request.signal.aborted) setSelection({ type: "error" });
      return false;
    }
  }

  function handleTap(point: Point) {
    // Too far out to tell which street was tapped, so move closer. On phones,
    // also move the tapped spot out from under the panel.
    const isFar = zoom < SIGNS_MIN_ZOOM - 1;
    if (isFar || !isWide) {
      setFocus({ ...point, zoom: isFar ? STREET_ZOOM : zoom, raised: !isWide });
    }
    void selectPoint(point);
  }

  function locate() {
    if (Platform.OS !== "web") return;
    setMessage("Finding you…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const point = { latitude: coords.latitude, longitude: coords.longitude };
        if (await selectPoint(point)) {
          setFocus({ ...point, zoom: STREET_ZOOM, raised: !isWide });
        }
      },
      () => setMessage("We couldn't get your location. Check your browser's permission."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const signsHidden = showSigns && zoom < SIGNS_MIN_ZOOM;
  const notice =
    message ??
    (loadFailed ? "Some map data didn't load. Is the server running?" : null) ??
    (signsHidden ? "Zoom in to see parking signs" : null);

  return (
    <View style={styles.screen}>
      <NycMap
        visibleLayers={visibleLayers}
        showSigns={showSigns}
        selectedPoint={selectedPoint}
        focus={focus}
        onSelectPoint={handleTap}
        onSelectPlace={(place) => {
          clearSelection();
          setSelection({ type: "place", place });
        }}
        onZoomChange={setZoom}
        onLoadError={setLoadFailed}
      />

      <View style={styles.top}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>P</Text>
          </View>
          <View>
            <Text role="heading" style={styles.name}>
              ParkSafe NYC
            </Text>
            <Text style={styles.tagline}>Find a spot. Not a ticket.</Text>
          </View>
        </View>
        <LayerBar
          wrap={isWide}
          showSigns={showSigns}
          visibleLayers={visibleLayers}
          onToggleSigns={() => setShowSigns(!showSigns)}
          onToggleLayer={toggleLayer}
        />
        {notice && (
          <View style={styles.notice}>
            <Text role="status" style={styles.noticeText}>
              {notice}
            </Text>
          </View>
        )}
      </View>

      <View style={[styles.bottom, isWide && styles.bottomWide]}>
        {showSigns && !signsHidden && !selection && (
          <View style={styles.legend}>
            {LEGEND.map(({ label, color, border }) => (
              <View key={label} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: color, borderColor: border }]} />
                <Text style={styles.legendText}>{label}</Text>
              </View>
            ))}
          </View>
        )}
        {selection && <InfoPanel selection={selection} onClose={clearSelection} />}
      </View>

      {(isWide || !selection) && (
        <Pressable role="button" aria-label="Show my location" onPress={locate} style={styles.locate}>
          <View style={styles.locateRing}>
            <View style={styles.locateDot} />
          </View>
        </Pressable>
      )}
      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.outside, overflow: "hidden" },
  top: { position: "absolute", top: 12, left: 0, right: 0, pointerEvents: "box-none" },
  brand: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginLeft: 12,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 16,
    borderRadius: 14,
    backgroundColor: colors.black,
  },
  logo: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.yellow,
  },
  logoText: { color: colors.black, fontSize: 24, fontWeight: "900" },
  name: { color: colors.white, fontSize: 17, fontWeight: "800" },
  tagline: { color: colors.yellow, fontSize: 13, fontWeight: "500" },
  notice: {
    alignSelf: "center",
    marginTop: 4,
    marginHorizontal: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.yellow,
  },
  noticeText: { color: colors.black, fontSize: 14, fontWeight: "600" },
  bottom: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    maxHeight: "55%",
    pointerEvents: "box-none",
  },
  bottomWide: { right: undefined, width: 380, maxHeight: "75%" },
  legend: {
    alignSelf: "flex-start",
    gap: 6,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.white,
    boxShadow: "0 1px 6px rgba(0, 0, 0, 0.16)",
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  legendDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1.5 },
  legendText: { color: colors.black, fontSize: 13 },
  locate: {
    position: "absolute",
    right: 14,
    bottom: 48,
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 26,
    backgroundColor: colors.white,
    boxShadow: "0 2px 10px rgba(0, 0, 0, 0.2)",
  },
  locateRing: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    borderWidth: 2.5,
    borderColor: colors.black,
  },
  locateDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.black },
});
