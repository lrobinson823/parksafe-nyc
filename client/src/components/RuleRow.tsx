import { StyleSheet, Text, View } from "react-native";
import type { Rule, WeekTime } from "../api";
import { formatChange, formatPeriods, formatRuleTitle, formatSeason } from "../format";
import { colors } from "../theme";
import { isParkable } from "../verdict";

function getBadge(rule: Rule, isPlanned: boolean) {
  if (rule.active === null) return { text: "Check sign", background: colors.white, color: colors.black };
  if (!rule.applies) return { text: isPlanned ? "Not then" : "Not now", background: colors.surface, color: colors.gray };
  if (isParkable(rule) && rule.overLimit) {
    return { text: "Too long", background: colors.restricted, color: colors.white };
  }
  return isParkable(rule)
    ? { text: isPlanned ? "Applies" : "In effect", background: colors.paid, color: colors.black }
    : { text: isPlanned ? "Applies" : "In effect", background: colors.restricted, color: colors.white };
}

interface RuleRowProps {
  rule: Rule;
  start: WeekTime; // Now, or when the plan starts
  isPlanned: boolean;
}

export function RuleRow({ rule, start, isPlanned }: RuleRowProps) {
  const badge = getBadge(rule, isPlanned);
  const change = formatChange(rule, start);
  const season = rule.active === null ? null : formatSeason(rule);
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.title}>{formatRuleTitle(rule)}</Text>
        <Text style={styles.detail}>
          {rule.active === null ? `“${rule.text}”` : formatPeriods(rule.periods)}
          {rule.schoolDaysOnly && " (school days)"}
        </Text>
        {season && <Text style={styles.detail}>{season}</Text>}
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
