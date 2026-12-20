import { Pressable, StyleSheet, Text, View } from "react-native";
import type { CurbStatus } from "../api";
import { colors } from "../theme";

const ITEMS: { status: CurbStatus; label: string; now: string; color: string }[] = [
  { status: "restricted", label: "Restricted", now: " now", color: colors.restricted },
  { status: "paid", label: "Meter or time limit", now: "", color: colors.paid },
  { status: "inactive", label: "No posted restriction", now: " now", color: colors.inactive },
  { status: "unknown", label: "Check the sign", now: "", color: colors.unknown },
];

interface LegendProps {
  when: string | null; // The planned time. null = now
  hiddenStatuses: ReadonlySet<CurbStatus>;
  onToggle: (status: CurbStatus) => void;
}

// Explains the colors. Each one can be turned off to see the others better.
export function Legend({ when, hiddenStatuses, onToggle }: LegendProps) {
  return (
    <View style={styles.legend}>
      {when && <Text style={styles.when}>{when}</Text>}
      {ITEMS.map(({ status, label, now, color }) => {
        const on = !hiddenStatuses.has(status);
        return (
          <Pressable
            key={status}
            role="switch"
            aria-checked={on}
            aria-label={label}
            onPress={() => onToggle(status)}
            style={[styles.item, !on && styles.off]}
          >
            <View style={[styles.line, { backgroundColor: color }]} />
            <Text style={[styles.text, !on && styles.textOff]}>
              {label}
              {!when && now}
            </Text>
          </Pressable>
        );
      })}
      <Text style={styles.note}>
        {hiddenStatuses.size > 0 ? "Some curbs are hidden" : "Tap a color to hide it"}
      </Text>
      <Text style={styles.note}>Faint lines are less certain</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    alignSelf: "flex-start",
    gap: 2,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.white,
    boxShadow: "0 1px 6px rgba(0, 0, 0, 0.16)",
  },
  when: { color: colors.black, fontSize: 13, fontWeight: "700", marginBottom: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 },
  off: { opacity: 0.45 },
  line: { width: 18, height: 5, borderRadius: 2 },
  text: { color: colors.black, fontSize: 13 },
  textOff: { textDecorationLine: "line-through" },
  note: { color: colors.gray, fontSize: 12 },
});
