import { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Nearby, Place } from "../api";
import { formatFieldName, formatFieldValue, formatStreet } from "../format";
import { LAYERS } from "../layers";
import { colors } from "../theme";
import { RuleRow } from "./RuleRow";

const SIDES: Record<string, string> = { N: "North", S: "South", E: "East", W: "West" };
const HYDRANT_WARNING_FEET = 30; // Twice the legal 15 feet, because taps aren't exact

export type Selection =
  | { type: "place"; place: Place }
  | { type: "loading" }
  | { type: "error" }
  | { type: "nearby"; nearby: Nearby };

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
      return <NearbyInfo nearby={selection.nearby} />;
  }
}

function PlaceInfo({ place }: { place: Place }) {
  const layer = LAYERS.find(({ kind }) => kind === place.kind);
  const fields = Object.entries(place.details)
    .map(([key, value]) => [formatFieldName(key), formatFieldValue(value)] as const)
    .filter(([, value]) => value !== null);
  return (
    <>
      <Text style={styles.kicker}>{layer?.label}</Text>
      <Text role="heading" style={styles.heading}>
        {place.name === place.name.toUpperCase() ? formatStreet(place.name) : place.name}
      </Text>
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
      {place.kind === "STREET_CLOSURE" && (
        <Text style={styles.body}>
          From a construction permit. The street may not be closed the whole time.
        </Text>
      )}
    </>
  );
}

function NearbyInfo({ nearby }: { nearby: Nearby }) {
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
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday.format(new Date()));

  return (
    <>
      <Text role="heading" style={styles.heading}>
        Posted rules near here
      </Text>
      {nearby.hydrantFeet !== null && nearby.hydrantFeet <= HYDRANT_WARNING_FEET && (
        <Text style={styles.warning}>
          Hydrant about {nearby.hydrantFeet} feet away. Keep at least 15 feet clear.
        </Text>
      )}
      {nearby.sides.length === 0 && (
        <Text style={styles.body}>
          We have no signs within 150 feet. That doesn't mean parking is allowed.
        </Text>
      )}
      {nearby.sides.map(({ street, side, from, to, rules }) => (
        <View key={[street, side, from, to].join()} style={styles.side}>
          <Text style={styles.street}>
            {formatStreet(street)}, {SIDES[side]?.toLowerCase() ?? side} side
          </Text>
          <Text style={styles.between}>
            {formatStreet(from)} to {formatStreet(to)}
          </Text>
          {rules.map((rule) => (
            <RuleRow key={rule.text} rule={rule} today={today} />
          ))}
        </View>
      ))}
      <Text style={styles.note}>
        Some signs cover only part of a block, and temporary signs aren't included. The posted sign
        always takes priority.
        {nearby.updatedAt &&
          ` Sign data from ${new Date(nearby.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`}
      </Text>
    </>
  );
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
  side: { marginTop: 14 },
  street: { color: colors.black, fontSize: 16, fontWeight: "700" },
  between: { color: colors.gray, fontSize: 13, marginBottom: 8 },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17, marginTop: 14 },
  field: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 8, gap: 2 },
  fieldName: { color: colors.gray, fontSize: 13 },
  fieldValue: { color: colors.black, fontSize: 15 },
});
