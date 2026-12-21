import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Arrival, WeekTime } from "../api";
import { formatWeekTime } from "../format";
import { formatShare, getShare } from "../spots";
import { colors } from "../theme";

const HEIGHT = 56;

interface ArrivalChartProps {
  arrivals: Arrival[];
  start: WeekTime;
  onSelect: (start: WeekTime) => void;
}

// How much curb the rules leave open at other arrival times. Tap a bar to move the plan.
export function ArrivalChart({ arrivals, start, onSelect }: ArrivalChartProps) {
  const most = Math.max(0.01, ...arrivals.map(getShare));
  const toHeight = (share: number) => (share === 0 ? 0 : Math.max(2, (share / most) * HEIGHT));
  return (
    <View>
      <View role="radiogroup" aria-label="Arrive at another time" style={styles.bars}>
        {arrivals.map((arrival) => {
          const { start: time, free, paid } = arrival;
          const isSelected = time.day === start.day && time.minute === start.minute;
          const label = time.minute % 120 === 0 ? formatWeekTime(time) : "";
          return (
            <Pressable
              key={`${time.day}-${time.minute}`}
              role="radio"
              aria-checked={isSelected}
              aria-label={`${formatWeekTime(time)}: ${formatShare(free)} of nearby curb has no posted restriction, ${formatShare(paid)} has a meter or time limit`}
              onPress={() => onSelect(time)}
              style={styles.slot}
            >
              <View style={[styles.column, isSelected && styles.columnSelected]}>
                <View style={[styles.bar, styles.paid, { height: toHeight(paid) }]} />
                <View style={[styles.bar, styles.free, { height: toHeight(free) }]} />
              </View>
              <Text style={styles.time}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <View style={[styles.swatch, styles.free]} />
        <Text style={styles.legendText}>No posted restriction</Text>
        <View style={[styles.swatch, styles.paid]} />
        <Text style={styles.legendText}>Meter or time limit</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row" },
  slot: { flex: 1, alignItems: "center" },
  column: {
    alignSelf: "stretch",
    height: HEIGHT + 10,
    justifyContent: "flex-end",
    gap: 2,
    paddingHorizontal: 3,
    paddingBottom: 3,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "transparent",
  },
  columnSelected: { borderColor: colors.black },
  bar: { borderRadius: 2 },
  free: { backgroundColor: colors.inactive },
  paid: { backgroundColor: colors.paid },
  time: { width: 56, flexShrink: 0, height: 16, color: colors.gray, fontSize: 11, textAlign: "center" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { color: colors.gray, fontSize: 12, marginRight: 8 },
});
