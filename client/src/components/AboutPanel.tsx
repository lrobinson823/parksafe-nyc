import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  LAYER_ICONS,
  PARKING_ICON,
  SEARCH_ICON,
  SWAP_ICON,
  WEEK_ICON,
} from "../icons";
import { LAYERS } from "../layers";
import { colors } from "../theme";
import { Icon } from "./Icon";

interface Feature {
  icon: string;
  color: string;
  title: string;
  text: string;
  points?: { label: string; text: string }[]; // A short list after the text
  after?: string;
}

const FEATURES: Feature[] = [
  {
    icon: PARKING_ICON,
    color: colors.restricted,
    title: "Every curb, colored by its signs",
    text: "Zoom in and each side of the street shows what its signs say right now. Red: no parking. Yellow: meter or time limit. Gray: no posted rule. Purple: a sign we can't read yet, so check it. Tap any curb to see its signs and when the rules change next.",
  },
  {
    icon: WEEK_ICON,
    color: colors.black,
    title: "Plan ahead with When",
    text: "Parking later? Tap When and pick the day, the time you'll arrive and how long you'll stay. The curbs recolor for your whole stay, so a spot that's fine now but gets swept at 8 AM tomorrow shows up red.",
  },
  {
    icon: SEARCH_ICON,
    color: colors.black,
    title: "Find a parking window near where you're going",
    text: "Search a place or address, choose how far you're willing to walk, then pick how you're planning:",
    points: [
      {
        label: "Set time",
        text: "you know when you'll arrive. See the curbs nearby where the signs let you park for your whole stay.",
      },
      {
        label: "Set day",
        text: "you know the day, not the time. See when street sweeping ends nearby that day.",
      },
      {
        label: "All week",
        text: "any day works. See every sweeping window around you in the next 7 days.",
      },
    ],
    after:
      "Street sweeping empties whole blocks at once, so arriving a few minutes before it ends is your best chance at a space. You choose how early.",
  },
  {
    icon: WEEK_ICON,
    color: colors.found,
    title: "Park for a week",
    text: "Curbs across the city where the only rule is street sweeping, once a week. Park right after the sweep and you can stay almost 7 days without moving your car. Filter by the day and time sweeping happens to match your schedule.",
  },
  {
    icon: SWAP_ICON,
    color: colors.found,
    title: "Easy swaps",
    text: "Blocks where one side is swept right before the other, the same day or the next. While your side is swept, move across the street. When it's done, move back to a freshly cleared curb. Filter by day and time too.",
  },
  {
    icon: LAYER_ICONS.HYDRANT,
    color: LAYERS.find(({ kind }) => kind === "HYDRANT")!.color,
    title: "Know what's around",
    text: "Turn on map layers for hydrants (no parking within 15 feet), meters and their rates, subway stations and entrances, bus stops and bus lanes, EV chargers, gas stations, carshare spots, restrooms, free Wi-Fi and street closures.",
  },
];

// What ParkSafe is for, shown on the first visit and from the logo
export function AboutPanel({ onClose }: { onClose: () => void }) {
  return (
    <View style={styles.panel}>
      <Pressable
        role="button"
        aria-label="Close"
        onPress={onClose}
        style={styles.close}
      >
        <Text style={styles.closeText}>×</Text>
      </Pressable>
      <ScrollView contentContainerStyle={styles.content}>
        <Text role="heading" style={styles.heading}>
          Parking in NYC, made easier
        </Text>
        <Text style={styles.body}>
          ParkSafe reads the city's 440,000 official parking signs and shows
          what they say on every curb. Plan when and where to park around street
          sweeping and other rules, before you start circling the block.
        </Text>
        {FEATURES.map(({ icon, color, title, text, points, after }) => (
          <View key={title} style={styles.feature}>
            <View style={styles.icon}>
              <Icon shape={icon} color={color} size={32} />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>{title}</Text>
              <Text style={styles.featureBody}>{text}</Text>
              {points?.map((point) => (
                <Text
                  key={point.label}
                  style={[styles.featureBody, styles.point]}
                >
                  <Text style={styles.pointLabel}>{point.label}:</Text>{" "}
                  {point.text}
                </Text>
              ))}
              {after && (
                <Text style={[styles.featureBody, styles.after]}>{after}</Text>
              )}
            </View>
          </View>
        ))}
        <Text style={styles.note}>
          ParkSafe shows what the signs allow, not whether a space is free.
          Temporary signs, driveways and some hydrants aren't on the map, so
          always check the posted sign. Data from NYC Open Data, updated daily.
        </Text>
        <Pressable role="button" onPress={onClose} style={styles.button}>
          <Text style={styles.buttonText}>Start parking smarter</Text>
        </Pressable>
        <Text style={styles.credit}>
          Created by <Text style={styles.creditName}>Lamar Robinson</Text>
        </Text>
      </ScrollView>
    </View>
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
  content: { padding: 18, gap: 10 },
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
  heading: {
    color: colors.black,
    fontSize: 20,
    fontWeight: "800",
    paddingRight: 36,
  },
  body: { color: colors.black, fontSize: 15, lineHeight: 21 },
  feature: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: { marginTop: 1 },
  featureText: { flex: 1, gap: 1 },
  featureTitle: { color: colors.black, fontSize: 15, fontWeight: "700" },
  featureBody: { color: colors.gray, fontSize: 14, lineHeight: 19 },
  point: { paddingLeft: 10, marginTop: 3 },
  pointLabel: { color: colors.black, fontWeight: "700" },
  after: { marginTop: 4 },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17, marginTop: 4 },
  credit: { color: colors.gray, fontSize: 12, textAlign: "center", marginTop: 2 },
  creditName: { color: colors.black, fontWeight: "700" },
  button: {
    alignItems: "center",
    justifyContent: "center",
    height: 46,
    borderRadius: 12,
    backgroundColor: colors.yellow,
    marginTop: 2,
  },
  buttonText: { color: colors.black, fontSize: 16, fontWeight: "800" },
});
