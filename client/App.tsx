import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  fetchFinds,
  fetchNearby,
  fetchSpots,
  fetchSweeps,
  type CurbStatus,
  type Destination,
  type FindInfo,
  type FindKind,
  type Finds,
  type LayerKind,
  type Point,
  type Spot,
  type Spots,
  type Sweep,
  type WeekTime,
} from "./src/api";
import { AboutPanel } from "./src/components/AboutPanel";
import { FinderPanel } from "./src/components/FinderPanel";
import { InfoPanel, type Selection } from "./src/components/InfoPanel";
import { PhoneSheet } from "./src/components/PhoneSheet";
import { LayerBar } from "./src/components/LayerBar";
import { Legend } from "./src/components/Legend";
import { Planner } from "./src/components/Planner";
import { SearchBox } from "./src/components/SearchBox";
import { SpotsPanel } from "./src/components/SpotsPanel";
import { toFindFilter, type FindTime } from "./src/finds";
import { RULES_MIN_ZOOM } from "./src/layers";
import { NycMap } from "./src/map/NycMap";
import type { Focus } from "./src/map/types";
import {
  formatSweepDay,
  formatPlan,
  formatPlanRange,
  getDefaultPlan,
  getNycNow,
  type SweepDay,
  type Plan,
} from "./src/plan";
import { getBestSweep, getSweepsAhead, walkToFeet } from "./src/spots";
import { colors } from "./src/theme";

const WIDE_SCREEN = 760; // The panel moves from the bottom to the side
const STREET_ZOOM = 17;
const DEFAULT_WALK = 5; // Minutes
const DEFAULT_EARLY = 30; // Minutes before sweeping ends
const NO_SPOTS: Spot[] = [];

function toggle<Item>(items: ReadonlySet<Item>, item: Item): ReadonlySet<Item> {
  const next = new Set(items);
  if (!next.delete(item)) next.add(item);
  return next;
}

// The zoom that fits a circle in the free part of the screen. One pixel is about
// 3 feet at zoom 16, and half that at each next zoom.
function getZoomFor(radiusFeet: number, pixels: number): number {
  return 16 + Math.log2((pixels * 2.97) / (2 * radiusFeet));
}

export default function App() {
  const { width, height } = useWindowDimensions();
  const isWide = width >= WIDE_SCREEN;
  // Only parking rules at first: people turn on what else they want
  const [visibleLayers, setVisibleLayers] = useState<ReadonlySet<LayerKind>>(
    new Set<LayerKind>(),
  );
  const [showRules, setShowRules] = useState(true);
  const [hiddenStatuses, setHiddenStatuses] = useState<ReadonlySet<CurbStatus>>(
    new Set(),
  );
  const [chosenPlan, setPlan] = useState<Plan | null>(null); // null = right now
  const [sweepDay, setSweepDay] = useState<SweepDay | null>(null); // null = don't look for sweeping
  const [sweeps, setSweeps] = useState<Sweep[] | "error" | null>(null); // null = loading
  const [pickedTime, setPickedTime] = useState<WeekTime | null>(null); // Instead of the best one
  const [earlyMinutes, setEarlyMinutes] = useState(DEFAULT_EARLY);
  const [isPlanning, setIsPlanning] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [showAbout, setShowAbout] = useState(isFirstVisit); // What ParkSafe is for
  const [selectedPoint, setSelectedPoint] = useState<Point | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [walkMinutes, setWalkMinutes] = useState(DEFAULT_WALK);
  const [spots, setSpots] = useState<Spots | "error" | null>(null); // null = loading
  const [finder, setFinder] = useState<FindKind | null>(null); // Highlights curbs in the whole city
  const [finds, setFinds] = useState<Finds | "error" | null>(null); // null = loading
  const [findDay, setFindDay] = useState<number | null>(null); // null = any day
  const [findTime, setFindTime] = useState<FindTime | null>(null); // When sweeping starts. null = any
  const center = useRef<Point>(undefined); // Of the map
  const nearbyRequest = useRef<AbortController | null>(null);

  // What's left to choose from
  const sweepsAhead = useMemo(() => {
    if (sweepDay === null || !sweeps || sweeps === "error") return sweeps;
    return getSweepsAhead(sweeps, sweepDay, getNycNow());
  }, [sweepDay, sweeps]);

  // After sweeping, the plan starts when it ends
  const plan = useMemo(() => {
    if (
      !chosenPlan ||
      sweepDay === null ||
      !sweepsAhead ||
      sweepsAhead === "error"
    )
      return chosenPlan;
    return {
      ...chosenPlan,
      ...(pickedTime ?? getBestSweep(sweepsAhead)?.ends),
    };
  }, [chosenPlan, sweepDay, sweepsAhead, pickedTime]);

  const afterCleaning = sweepDay !== null;
  const durationMinutes = chosenPlan?.durationMinutes;
  useEffect(() => {
    if (!destination || !afterCleaning || !durationMinutes) return;
    const request = new AbortController();
    fetchSweeps(
      destination,
      walkToFeet(walkMinutes),
      durationMinutes,
      request.signal,
    )
      .then(setSweeps)
      .catch(() => {
        if (!request.signal.aborted) setSweeps("error");
      });
    return () => request.abort();
  }, [destination, walkMinutes, durationMinutes, afterCleaning]);

  useEffect(() => {
    if (!destination || !plan) return;
    const request = new AbortController();
    fetchSpots(
      destination,
      walkToFeet(walkMinutes),
      plan,
      afterCleaning,
      request.signal,
    )
      .then(setSpots)
      .catch(() => {
        if (!request.signal.aborted) setSpots("error");
      });
    return () => request.abort();
  }, [destination, walkMinutes, plan, afterCleaning]);

  useEffect(() => {
    if (!finder) return;
    const request = new AbortController();
    fetchFinds(finder, request.signal)
      .then(setFinds)
      .catch(() => {
        if (!request.signal.aborted) setFinds("error");
      });
    return () => request.abort();
  }, [finder]);

  // Anything else the person opens takes the place of the about card
  useEffect(() => {
    if (selection || isPlanning || finder || destination) closeAbout();
  }, [selection, isPlanning, finder, destination]);

  function closeAbout() {
    setShowAbout(false);
    rememberVisit();
  }

  function changeFinder(next: FindKind | null) {
    clearSelection();
    setIsPlanning(false);
    setFinds(null);
    setFindDay(null);
    setFindTime(null);
    setFinder(next);
  }

  function showArea(point: Point, minutes: number) {
    const room = isWide
      ? Math.min(width - 400, height - 160)
      : Math.min(width, height * 0.4);
    setFocus({
      ...point,
      zoom: getZoomFor(walkToFeet(minutes), room),
      raised: !isWide,
    });
  }

  function selectDestination(next: Destination) {
    clearSelection();
    setMessage(null);
    setIsPlanning(false);
    setSpots(null);
    setSweeps(null);
    setPickedTime(null);
    setDestination(next);
    if (!plan) setPlan(getDefaultPlan(getNycNow()));
    showArea(next, walkMinutes);
  }

  function changeWalk(minutes: number) {
    setWalkMinutes(minutes);
    setPickedTime(null);
    if (destination) showArea(destination, minutes);
  }

  function selectSpot({ point }: Spot) {
    setFocus({ ...point, zoom: STREET_ZOOM, raised: !isWide });
    void selectPoint(point);
  }

  function closeSelection() {
    clearSelection();
    if (destination) showArea(destination, walkMinutes);
  }

  function changeSweepDay(next: SweepDay | null) {
    if (sweepDay === null) setSweeps(null); // They can be from another destination
    if ((sweepDay === null) !== (next === null)) setSpots(null);
    setPlan(plan); // Continue from the time on screen
    setPickedTime(null);
    setSweepDay(next);
  }

  function changePlan(next: Plan | null) {
    const isSameTime =
      next && plan && next.day === plan.day && next.minute === plan.minute;
    if (!isSameTime) setSweepDay(null);
    setPickedTime(null);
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

  async function selectPoint(
    point: Point,
    forPlan = plan,
    find: FindInfo | null = null,
  ) {
    nearbyRequest.current?.abort(); // Only the latest tap counts
    const request = new AbortController();
    nearbyRequest.current = request;
    setMessage(null);
    setSelectedPoint(point);
    setSelection({ type: "loading" });
    try {
      const nearby = await fetchNearby(point, forPlan, request.signal);
      setSelection({ type: "nearby", nearby, plan: forPlan, find, point });
      return nearby.insideNyc;
    } catch {
      if (!request.signal.aborted) setSelection({ type: "error" });
      return false;
    }
  }

  function handleTap(point: Point, find?: FindInfo) {
    setIsPlanning(false);
    // Too far out to tell which street was tapped, so move closer. On phones,
    // also move the tapped spot out from under the panel.
    const isFar = zoom < RULES_MIN_ZOOM;
    if (isFar || !isWide) {
      setFocus({ ...point, zoom: isFar ? STREET_ZOOM : zoom, raised: !isWide });
    }
    void selectPoint(point, plan, find);
  }

  function locate() {
    if (Platform.OS !== "web") return;
    setIsPlanning(false);
    setMessage("Finding you…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const point = {
          latitude: coords.latitude,
          longitude: coords.longitude,
        };
        if (await selectPoint(point)) {
          setFocus({ ...point, zoom: STREET_ZOOM, raised: !isWide });
        }
      },
      () =>
        setMessage(
          "We couldn't get your location. Check your browser's permission.",
        ),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const selectedLine =
    selection?.type === "nearby" && selection.nearby.insideNyc
      ? (selection.nearby.curb?.line ?? null)
      : null;
  // The highlighted curbs take the place of the rules
  const rulesVisible = showRules && !finder;
  const rulesHidden = rulesVisible && zoom < RULES_MIN_ZOOM;
  const notice =
    message ??
    (loadFailed ? "Some map data didn't load. Is the server running?" : null) ??
    (rulesHidden ? "Zoom in to see parking rules" : null);

  const when = !plan
    ? "Now"
    : sweepDay === null
      ? formatPlan(plan)
      : formatSweepDay(sweepDay);

  const search = (
    <SearchBox
      destination={destination}
      getNear={() => center.current}
      onSelect={selectDestination}
      onClear={() => {
        clearSelection();
        changeSweepDay(null);
        setDestination(null);
      }}
    />
  );

  const panel =
    isPlanning && plan ? (
      <Planner
        plan={plan}
        onChange={changePlan}
        onReset={() => {
          changePlan(destination ? getDefaultPlan(getNycNow()) : null);
          setIsPlanning(false);
        }}
        onDone={() => setIsPlanning(false)}
      />
    ) : selection ? (
      <InfoPanel selection={selection} onClose={closeSelection} />
    ) : finder ? (
      <FinderPanel
        kind={finder}
        finds={finds}
        day={findDay}
        onChangeDay={setFindDay}
        time={findTime}
        onChangeTime={setFindTime}
        onClose={() => changeFinder(null)}
      />
    ) : destination && plan ? (
      <SpotsPanel
        destination={destination}
        plan={plan}
        sweepDay={sweepDay}
        sweeps={sweepDay === null ? null : sweepsAhead}
        earlyMinutes={earlyMinutes}
        onChangeEarly={setEarlyMinutes}
        walkMinutes={walkMinutes}
        spots={spots}
        onChangeWalk={changeWalk}
        onChangeSweepDay={changeSweepDay}
        onChangeStay={(minutes) =>
          changePlan({ ...plan, durationMinutes: minutes })
        }
        onPickTime={(start) =>
          sweepDay === null
            ? changePlan({ ...plan, ...start })
            : setPickedTime(start)
        }
        onOpenPlanner={openPlanner}
        onSelect={selectSpot}
      />
    ) : showAbout ? (
      <AboutPanel onClose={closeAbout} />
    ) : (
      rulesVisible &&
      !rulesHidden && (
        <Legend
          when={plan && formatPlanRange(plan, getNycNow())}
          hiddenStatuses={hiddenStatuses}
          onToggle={(status) =>
            setHiddenStatuses(toggle(hiddenStatuses, status))
          }
        />
      )
    );
  // Which panel shows, so a new one opens at full size on phones.
  const panelKey =
    isPlanning && plan
      ? "plan"
      : selection
        ? `info-${idOf(selection)}`
        : finder
          ? `find-${finder}`
          : destination && plan
            ? `spots-${idOf(destination)}`
            : showAbout
              ? "about"
              : null;

  return (
    <View style={styles.screen}>
      <NycMap
        visibleLayers={visibleLayers}
        showRules={rulesVisible}
        hiddenStatuses={hiddenStatuses}
        plan={plan}
        selectedPoint={selectedPoint}
        selectedLine={selectedLine}
        destination={destination}
        radiusFeet={walkToFeet(walkMinutes)}
        spots={
          !finder && destination && spots && spots !== "error"
            ? spots.spots
            : NO_SPOTS
        }
        finds={finder && finds !== "error" ? finds : null}
        findFilter={toFindFilter(findDay, findTime)}
        focus={focus}
        onSelectPoint={handleTap}
        onSelectPlace={(place) => {
          setIsPlanning(false);
          clearSelection();
          setSelection({ type: "place", place });
        }}
        onMove={(nextZoom, nextCenter) => {
          setZoom(nextZoom);
          center.current = nextCenter;
        }}
        onLoadError={setLoadFailed}
      />

      <View style={styles.top}>
        <View style={styles.header}>
          <Pressable
            role="button"
            aria-label="About ParkSafe NYC"
            onPress={() => (showAbout ? closeAbout() : setShowAbout(true))}
            style={styles.brand}
          >
            <View style={styles.logo}>
              <Text style={styles.logoText}>P</Text>
            </View>
            <View>
              <Text role="heading" style={styles.name}>
                ParkSafe NYC
              </Text>
              <Text style={styles.tagline}>Find a spot. Not a ticket.</Text>
            </View>
          </Pressable>
          {isWide && <View style={styles.search}>{search}</View>}
          <Pressable
            role="button"
            aria-label={`When: ${when}`}
            aria-expanded={isPlanning}
            onPress={() => (isPlanning ? setIsPlanning(false) : openPlanner())}
            style={[styles.when, plan && styles.whenPlanned]}
          >
            <Text style={styles.whenLabel}>When</Text>
            <Text style={styles.whenText}>{when}</Text>
          </Pressable>
        </View>
        {!isWide && <View style={styles.searchRow}>{search}</View>}
        <LayerBar
          wrap={isWide}
          showRules={rulesVisible}
          finder={finder}
          visibleLayers={visibleLayers}
          onToggleRules={() => {
            if (finder) changeFinder(null);
            setShowRules(!rulesVisible);
          }}
          onToggleFinder={(kind) => changeFinder(kind === finder ? null : kind)}
          onToggleLayer={(kind) =>
            setVisibleLayers(toggle(visibleLayers, kind))
          }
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
        {isWide || !panelKey ? (
          panel
        ) : (
          <PhoneSheet resetKey={panelKey}>{panel}</PhoneSheet>
        )}
      </View>

      {(isWide ||
        (!selection &&
          !isPlanning &&
          !destination &&
          !finder &&
          !showAbout)) && (
        <Pressable
          role="button"
          aria-label="Show my location"
          onPress={locate}
          style={styles.locate}
        >
          <View style={styles.locateRing}>
            <View style={styles.locateDot} />
          </View>
        </Pressable>
      )}
      <StatusBar style="dark" />
    </View>
  );
}

const SEEN_KEY = "parksafe.seenAbout";

// Only the web app remembers visits for now
function isFirstVisit(): boolean {
  try {
    return Platform.OS === "web" && !window.localStorage.getItem(SEEN_KEY);
  } catch {
    return false; // Storage blocked: don't show the card on every visit
  }
}

function rememberVisit() {
  try {
    if (Platform.OS === "web") window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Storage blocked: nothing to remember
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.outside, overflow: "hidden" },
  top: {
    position: "absolute",
    top: 12,
    left: 0,
    right: 0,
    pointerEvents: "box-none",
  },
  header: {
    flexDirection: "row",
    gap: 8,
    marginHorizontal: 12,
    pointerEvents: "box-none",
    zIndex: 1, // Search results open over the layer buttons
  },
  search: { width: 360, flexShrink: 1 },
  searchRow: { marginTop: 8, marginHorizontal: 12, zIndex: 1 },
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
  locateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.black,
  },
});

// A number for each object, to tell one panel's contents from the next.
const objectIds = new WeakMap<object, number>();
let nextObjectId = 0;
function idOf(value: object) {
  if (!objectIds.has(value)) objectIds.set(value, nextObjectId++);
  return objectIds.get(value);
}
