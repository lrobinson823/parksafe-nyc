import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { FindInfo, Nearby, Place, Point, Rule, StreetSide, WeekTime } from "../api";
import { describeFind, formatSweep, SIDES } from "../finds";
import { formatFieldName, formatFieldValue, formatStreet } from "../format";
import { LAYER_ICONS } from "../icons";
import { LAYERS } from "../layers";
import { formatPlanRange, getNycNow, type Plan } from "../plan";
import { colors } from "../theme";
import { getVerdict } from "../verdict";
import { Directions } from "./Directions";
import { Icon } from "./Icon";
import { RuleRow } from "./RuleRow";

const HYDRANT_WARNING_FEET = 30; // Twice the legal 15 feet, because taps aren't exact

const VERDICT_COLORS = {
  restricted: { background: colors.restricted, text: colors.white },
  paid: { background: colors.paid, text: colors.black },
  unknown: { background: colors.unknown, text: colors.white },
  inactive: { background: "#E9ECEF", text: colors.black },
};

export type Selection =
  | { type: "place"; place: Place }
  | { type: "loading" }
  | { type: "error" }
  | { type: "nearby"; nearby: Nearby; plan: Plan | null; find: FindInfo | null; point: Point };

export function InfoPanel({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  return (
    <View style={styles.panel}>
      <Pressable role="button" aria-label="Close" onPress={onClose} style={styles.close}>
        <Text style={styles.closeText}>×</Text>
      </Pressable>
      <ScrollView contentContainerStyle={styles.content}>{renderSelection(selection)}</ScrollView>
    </View>
  );
}

function renderSelection(selection: Selection): ReactNode {
  switch (selection.type) {
    case "place":
      return <PlaceInfo place={selection.place} />;
    case "loading":
      return <Text style={styles.body}>Reading the signs…</Text>;
    case "error":
      return <Text style={styles.body}>Couldn't load the parking rules. Try again in a moment.</Text>;
    case "nearby":
      return <NearbyInfo {...selection} />;
  }
}

function PlaceInfo({ place }: { place: Place }) {
  const layer = LAYERS.find(({ kind }) => kind === place.kind);
  const fields = Object.entries(place.details)
    .map(([key, value]) => [formatFieldName(key), formatFieldValue(value)] as const)
    .filter(([, value]) => value !== null);
  return (
    <>
      <View style={styles.kind}>
        {layer && <Icon shape={LAYER_ICONS[place.kind]} color={layer.color} />}
        <Text style={styles.kicker}>{layer?.label}</Text>
      </View>
      <Text role="heading" style={styles.heading}>
        {place.name === place.name.toUpperCase() ? formatStreet(place.name) : place.name}
      </Text>
      {place.point && <Directions to={place.point} label={place.name} />}
      {fields.map(([name, value]) => (
        <View key={name} style={styles.field}>
          <Text style={styles.fieldName}>{name}</Text>
          <Text style={styles.fieldValue}>{value}</Text>
        </View>
      ))}
      {place.kind === "HYDRANT" && (
        <Text style={styles.body}>Parking within 15 feet of a hydrant is illegal.</Text>
      )}
      {place.kind === "EV_CHARGER" && (
        <Text style={styles.body}>
          We don't know if a plug is free right now. Check with the charging network.
        </Text>
      )}
      {place.kind === "GAS_STATION" && (
        <Text style={styles.body}>We don't have prices or opening hours.</Text>
      )}
      {place.kind === "STREET_CLOSURE" && (
        <Text style={styles.body}>
          From a construction permit. The street may not be closed the whole time.
        </Text>
      )}
    </>
  );
}

interface NearbyInfoProps {
  nearby: Nearby;
  plan: Plan | null;
  find: FindInfo | null;
  point: Point;
}

function NearbyInfo({ nearby, plan, find, point }: NearbyInfoProps) {
  const [showAll, setShowAll] = useState(false);
  if (!nearby.insideNyc) {
    return (
      <>
        <Text role="heading" style={styles.heading}>
          Outside of NYC
        </Text>
        <Text style={styles.body}>ParkSafe only covers the five boroughs.</Text>
      </>
    );
  }
  const { start, curb, sides, hydrantFeet, updatedAt } = nearby;
  const verdict = getVerdict(curb, start, plan);
  const { background, text } = VERDICT_COLORS[verdict.status];

  return (
    <>
      {curb && <SideTitle side={curb} />}
      {find && <FindTip find={find} />}
      {plan && <Text style={styles.when}>For {formatPlanRange(plan, getNycNow())}</Text>}
      <View style={[styles.verdict, { backgroundColor: background }, !curb && styles.verdictFirst]}>
        <Text role="heading" style={[styles.verdictTitle, { color: text }]}>
          {verdict.title}
        </Text>
        {verdict.details.map((detail) => (
          <Text key={detail} style={[styles.verdictDetail, { color: text }]}>
            {detail}
          </Text>
        ))}
      </View>
      <Directions to={point} label={curb ? formatStreet(curb.street) : "this spot"} />
      {hydrantFeet !== null && hydrantFeet <= HYDRANT_WARNING_FEET && (
        <Text style={styles.warning}>
          Hydrant about {hydrantFeet} feet away. Keep at least 15 feet clear.
        </Text>
      )}
      {curb && <RuleList rules={curb.rules} start={start} isPlanned={plan !== null} />}

      {sides.length > 0 && (
        <Pressable role="button" onPress={() => setShowAll(!showAll)} style={styles.more}>
          <Text style={styles.moreText}>{showAll ? "Hide nearby signs" : "Show all nearby signs"}</Text>
        </Pressable>
      )}
      {showAll &&
        sides.map((side) => (
          <View key={[side.street, side.side, side.from, side.to].join()} style={styles.side}>
            <SideTitle side={side} />
            <RuleList rules={side.rules} start={start} isPlanned={plan !== null} />
          </View>
        ))}
      <Text style={styles.note}>
        Temporary signs, driveways and curb markings aren't included. The posted sign always takes
        priority.{plan && " Rules can be different on holidays and snow days."}
        {updatedAt &&
          ` Sign data from ${new Date(updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`}
      </Text>
    </>
  );
}

// Why this curb is highlighted
function FindTip({ find }: { find: FindInfo }) {
  return (
    <View style={styles.find}>
      {find.sides.map(({ side, sweeps }) => (
        <Text key={side} style={styles.findTitle}>
          {find.swaps.length > 0 ? `${formatStreet(SIDES[side]!)} side swept ` : "Swept "}
          {sweeps.map(formatSweep).join(", ")}
        </Text>
      ))}
      {describeFind(find).map((text) => (
        <Text key={text} style={styles.findText}>
          {text}
        </Text>
      ))}
    </View>
  );
}

function SideTitle({ side: { street, side, from, to } }: { side: Omit<StreetSide, "rules"> }) {
  return (
    <View style={styles.sideTitle}>
      <Text style={styles.street}>
        {formatStreet(street)}, {SIDES[side] ?? side} side
      </Text>
      <Text style={styles.between}>
        {formatStreet(from)} to {formatStreet(to)}
      </Text>
    </View>
  );
}

interface RuleListProps {
  rules: Rule[];
  start: WeekTime;
  isPlanned: boolean;
}

function RuleList({ rules, ...time }: RuleListProps) {
  return rules.map((rule) => <RuleRow key={rule.text} rule={rule} {...time} />);
}

const styles = StyleSheet.create({
  panel: {
    flexShrink: 1,
    backgroundColor: colors.white,
    borderRadius: 18,
    boxShadow: "0 4px 24px rgba(0, 0, 0, 0.18)",
    overflow: "hidden",
  },
  content: { padding: 18, gap: 6 },
  close: {
    position: "absolute",
    top: 6,
    right: 6,
    zIndex: 1,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 26, color: colors.gray, lineHeight: 28 },
  kind: { flexDirection: "row", alignItems: "center", gap: 8 },
  kicker: { color: colors.gray, fontSize: 13, fontWeight: "600" },
  heading: { color: colors.black, fontSize: 20, fontWeight: "700", paddingRight: 36 },
  body: { color: colors.black, fontSize: 15, lineHeight: 21, paddingRight: 24 },
  warning: {
    backgroundColor: "#FFF3C4",
    borderRadius: 10,
    color: colors.black,
    fontSize: 14,
    fontWeight: "600",
    marginTop: 6,
    padding: 10,
  },
  find: { borderRadius: 12, backgroundColor: colors.found, gap: 5, padding: 14 },
  findTitle: { color: colors.white, fontSize: 15, fontWeight: "800" },
  findText: { color: colors.white, fontSize: 14, lineHeight: 20 },
  side: { marginTop: 14 },
  sideTitle: { paddingRight: 36 },
  verdict: { borderRadius: 12, gap: 3, marginTop: 4, marginBottom: 6, padding: 14 },
  verdictFirst: { marginTop: 34 }, // Clear of the close button
  verdictTitle: { fontSize: 19, fontWeight: "800" },
  verdictDetail: { fontSize: 15, fontWeight: "500" },
  more: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 12 },
  moreText: { color: colors.black, fontSize: 15, fontWeight: "600", textDecorationLine: "underline" },
  street: { color: colors.black, fontSize: 17, fontWeight: "700" },
  when: { color: colors.black, fontSize: 14, fontWeight: "600", paddingRight: 36 },
  between: { color: colors.gray, fontSize: 13, marginBottom: 8 },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17, marginTop: 14 },
  field: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 8, gap: 2 },
  fieldName: { color: colors.gray, fontSize: 13 },
  fieldValue: { color: colors.black, fontSize: 15 },
});
