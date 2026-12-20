import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { fetchNearby, type CurbStatus, type LayerKind, type Point } from "./src/api";
import { InfoPanel, type Selection } from "./src/components/InfoPanel";
import { LayerBar } from "./src/components/LayerBar";
import { Legend } from "./src/components/Legend";
import { Planner } from "./src/components/Planner";
import { RULES_MIN_ZOOM } from "./src/layers";
import { NycMap } from "./src/map/NycMap";
import type { Focus } from "./src/map/types";
import { formatPlan, formatPlanRange, getDefaultPlan, getNycNow, type Plan } from "./src/plan";
import { colors } from "./src/theme";

const WIDE_SCREEN = 760; // The panel moves from the bottom to the side
const STREET_ZOOM = 17;

function toggle<Item>(items: ReadonlySet<Item>, item: Item): ReadonlySet<Item> {
  const next = new Set(items);
  if (!next.delete(item)) next.add(item);
  return next;
}

export default function App() {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_SCREEN;
  const [visibleLayers, setVisibleLayers] = useState<ReadonlySet<LayerKind>>(
    new Set<LayerKind>(["SUBWAY_STATION", "HYDRANT"]),
  );
  const [showRules, setShowRules] = useState(true);
  const [hiddenStatuses, setHiddenStatuses] = useState<ReadonlySet<CurbStatus>>(new Set());
  const [plan, setPlan] = useState<Plan | null>(null); // null = right now
  const [isPlanning, setIsPlanning] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<Point | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const nearbyRequest = useRef<AbortController | null>(null);

  function changePlan(next: Plan | null) {
    setPlan(next);
    // The tapped curb stays selected, so its answer has to change too
    if (selectedPoint) void selectPoint(selectedPoint, next);
  }

  function openPlanner() {
    if (!plan) changePlan(getDefaultPlan(getNycNow()));
    setIsPlanning(true);
  }

  function clearSelection() {
    nearbyRequest.current?.abort();
    setSelection(null);
    setSelectedPoint(null);
  }

  async function selectPoint(point: Point, forPlan = plan) {
    nearbyRequest.current?.abort(); // Only the latest tap counts
    const request = new AbortController();
    nearbyRequest.current = request;
    setMessage(null);
    setSelectedPoint(point);
    setSelection({ type: "loading" });
    try {
      const nearby = await fetchNearby(point, forPlan, request.signal);
      setSelection({ type: "nearby", nearby, plan: forPlan });
      return nearby.insideNyc;
    } catch {
      if (!request.signal.aborted) setSelection({ type: "error" });
      return false;
    }
  }

  function handleTap(point: Point) {
    setIsPlanning(false);
    // Too far out to tell which street was tapped, so move closer. On phones,
    // also move the tapped spot out from under the panel.
    const isFar = zoom < RULES_MIN_ZOOM;
    if (isFar || !isWide) {
      setFocus({ ...point, zoom: isFar ? STREET_ZOOM : zoom, raised: !isWide });
    }
    void selectPoint(point);
  }

  function locate() {
    if (Platform.OS !== "web") return;
    setIsPlanning(false);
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

  const selectedLine =
    selection?.type === "nearby" && selection.nearby.insideNyc
      ? (selection.nearby.curb?.line ?? null)
      : null;
  const rulesHidden = showRules && zoom < RULES_MIN_ZOOM;
  const notice =
    message ??
    (loadFailed ? "Some map data didn't load. Is the server running?" : null) ??
    (rulesHidden ? "Zoom in to see parking rules" : null);

  return (
    <View style={styles.screen}>
      <NycMap
        visibleLayers={visibleLayers}
        showRules={showRules}
        hiddenStatuses={hiddenStatuses}
        plan={plan}
        selectedPoint={selectedPoint}
        selectedLine={selectedLine}
        focus={focus}
        onSelectPoint={handleTap}
        onSelectPlace={(place) => {
          setIsPlanning(false);
          clearSelection();
          setSelection({ type: "place", place });
        }}
        onZoomChange={setZoom}
        onLoadError={setLoadFailed}
      />

      <View style={styles.top}>
        <View style={styles.header}>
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
          <Pressable
            role="button"
            aria-label={`When: ${plan ? formatPlan(plan) : "now"}`}
            aria-expanded={isPlanning}
            onPress={() => (isPlanning ? setIsPlanning(false) : openPlanner())}
            style={[styles.when, plan && styles.whenPlanned]}
          >
            <Text style={styles.whenLabel}>When</Text>
            <Text style={styles.whenText}>{plan ? formatPlan(plan) : "Now"}</Text>
          </Pressable>
        </View>
        <LayerBar
          wrap={isWide}
          showRules={showRules}
          visibleLayers={visibleLayers}
          onToggleRules={() => setShowRules(!showRules)}
          onToggleLayer={(kind) => setVisibleLayers(toggle(visibleLayers, kind))}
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
        {isPlanning && plan ? (
          <Planner
            plan={plan}
            onChange={changePlan}
            onReset={() => {
              changePlan(null);
              setIsPlanning(false);
            }}
            onDone={() => setIsPlanning(false)}
          />
        ) : selection ? (
          <InfoPanel selection={selection} onClose={clearSelection} />
        ) : (
          showRules &&
          !rulesHidden && (
            <Legend
              when={plan && formatPlanRange(plan, getNycNow())}
              hiddenStatuses={hiddenStatuses}
              onToggle={(status) => setHiddenStatuses(toggle(hiddenStatuses, status))}
            />
          )
        )}
      </View>

      {(isWide || (!selection && !isPlanning)) && (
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
  header: { flexDirection: "row", gap: 8, marginHorizontal: 12, pointerEvents: "box-none" },
  when: {
    flexShrink: 1,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.white,
    boxShadow: "0 1px 6px rgba(0, 0, 0, 0.16)",
  },
  whenPlanned: { backgroundColor: colors.yellow },
  whenLabel: { color: colors.black, fontSize: 12, fontWeight: "500" },
  whenText: { color: colors.black, fontSize: 15, fontWeight: "800" },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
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
    maxHeight: "62%",
    pointerEvents: "box-none",
  },
  bottomWide: { right: undefined, width: 380, maxHeight: "75%" },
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
