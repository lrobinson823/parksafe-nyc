import { StyleSheet, Text, View } from "react-native";
import type { Rule } from "../api";
import { formatChange, formatPeriods, formatRuleTitle } from "../format";
import { colors } from "../theme";

function getBadge(rule: Rule) {
  if (rule.active === null) return { text: "Check sign", background: colors.white, color: colors.black };
  if (!rule.active) return { text: "Not now", background: colors.surface, color: colors.gray };
  const parkable = rule.category === "METERED" || rule.category === "TIME_LIMIT";
  return parkable && !rule.commercialOnly
    ? { text: "In effect", background: colors.paid, color: colors.black }
    : { text: "In effect", background: colors.restricted, color: colors.white };
}

export function RuleRow({ rule, today }: { rule: Rule; today: number }) {
  const badge = getBadge(rule);
  const change = formatChange(rule, today);
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.title}>{formatRuleTitle(rule)}</Text>
        <Text style={styles.detail}>
          {rule.active === null ? `“${rule.text}”` : formatPeriods(rule.periods)}
          {rule.schoolDaysOnly && " (school days)"}
        </Text>
        {change && <Text style={styles.detail}>{change}</Text>}
      </View>
      <View style={[styles.badge, { backgroundColor: badge.background }]}>
        <Text style={[styles.badgeText, { color: badge.color }]}>{badge.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  text: { flex: 1, gap: 2 },
  title: { color: colors.black, fontSize: 15, fontWeight: "600" },
  detail: { color: colors.gray, fontSize: 14 },
  badge: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
});
