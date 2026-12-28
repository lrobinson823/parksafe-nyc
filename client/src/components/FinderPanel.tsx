import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { FindKind, Finds } from "../api";
import { FIND_TIMES, toFindFilter, type FindTime } from "../finds";
import { DAY_NAMES } from "../plan";
import { colors } from "../theme";

const TEXTS: Record<
  FindKind,
  { title: string; explanation: string; unit: string; note: string }
> = {
  WEEK: {
    title: "Park for a week",
    explanation:
      "Street sweeping is the only posted rule on these curbs, and it's just once a week. Park right after it ends and you can stay until the next one, almost 7 days later.",
    unit: "sides of blocks",
    note: "NYC doesn't allow more than 7 days in a row in the same spot.",
  },
  SWAP: {
    title: "Easy swaps",
    explanation:
      "One side of these blocks is swept right before the other, later that day or the next day. Cross the street while your side is swept, then cross back when it's empty.",
    unit: "blocks",
    note: "Double parking while you wait is still illegal.",
  },
};

interface FinderPanelProps {
  kind: FindKind;
  finds: Finds | "error" | null; // null = loading
  day: number | null; // Only curbs swept on this day. null = any
  onChangeDay: (day: number | null) => void;
  time: FindTime | null; // Only curbs where sweeping starts then. null = any
  onChangeTime: (time: FindTime | null) => void;
  onClose: () => void;
}

// Explains the highlighted curbs across the city
export function FinderPanel(props: FinderPanelProps) {
  const { kind, finds, day, onChangeDay, time, onChangeTime, onClose } = props;
  const { title, explanation, unit, note } = TEXTS[kind];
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
          {title}
        </Text>
        <Text style={styles.body}>{explanation}</Text>
        <Text style={styles.label}>Swept on</Text>
        <View role="radiogroup" aria-label="Swept on" style={styles.days}>
          {[null, 1, 2, 3, 4, 5, 6, 0].map((choice) => (
            <Pressable
              key={choice}
              role="radio"
              aria-checked={choice === day}
              onPress={() => onChangeDay(choice)}
              style={[styles.day, choice === day && styles.dayOn]}
            >
              <Text style={styles.dayText}>
                {choice === null ? "Any" : DAY_NAMES[choice]}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Sweeping starts</Text>
        <View
          role="radiogroup"
          aria-label="Sweeping starts"
          style={[styles.days, styles.times]}
        >
          {[null, ...FIND_TIMES].map((choice) => {
            const letter = choice?.letter ?? null;
            return (
              <Pressable
                key={letter ?? "any"}
                role="radio"
                aria-checked={letter === time}
                aria-label={choice?.spoken ?? "Any time"}
                onPress={() => onChangeTime(letter)}
                style={[
                  styles.day,
                  letter === "e" || letter === "m" || letter === "d"
                    ? styles.morning
                    : styles.wide,
                  letter === time && styles.dayOn,
                ]}
              >
                <Text style={styles.dayText}>{choice?.label ?? "Any"}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text role="status" style={styles.status}>
          {finds === null
            ? "Looking across the city…"
            : finds === "error"
              ? "Couldn't load these. Try again in a moment."
              : `${countFinds(finds, toFindFilter(day, time)).toLocaleString("en-US")} ${unit}. Tap a blue line for details.`}
        </Text>
        <Text style={styles.note}>
          {note} We can't tell if a space will be open. Temporary signs,
          driveways, hydrants, holidays and snow days aren't included.
        </Text>
      </ScrollView>
    </View>
  );
}

function countFinds({ features }: Finds, filter: string | null): number {
  if (filter === null) return features.length;
  return features.filter(({ properties }) => properties.when.includes(filter))
    .length;
}

const styles = StyleSheet.create({
  panel: {
    flexShrink: 1,
    backgroundColor: colors.white,
    borderRadius: 18,
    boxShadow: "0 4px 24px rgba(0, 0, 0, 0.18)",
    overflow: "hidden",
  },
  content: { padding: 16, gap: 6 },
  close: {
    position: "absolute",
    top: 4,
    right: 4,
    zIndex: 1,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 26, color: colors.gray, lineHeight: 28 },
  heading: {
    color: colors.black,
    fontSize: 19,
    fontWeight: "800",
    paddingRight: 36,
  },
  body: { color: colors.black, fontSize: 14, lineHeight: 20 },
  label: { color: colors.gray, fontSize: 13, fontWeight: "600", marginTop: 2 },
  days: { flexDirection: "row", gap: 4 },
  day: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    height: 36,
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  times: { flexWrap: "wrap" },
  wide: { flexBasis: "40%" }, // Any and night on one row, the mornings on the next
  morning: { flexBasis: "30%" },
  dayOn: { backgroundColor: colors.yellow },
  dayText: { color: colors.black, fontSize: 13, fontWeight: "600" },
  status: {
    color: colors.black,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 2,
  },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17 },
});
