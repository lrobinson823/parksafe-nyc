import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatMinute } from "../format";
import {
  formatDuration,
  formatPlanRange,
  getDayOptions,
  getNycNow,
  STAY_OPTIONS,
  type Plan,
} from "../plan";
import { colors } from "../theme";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const HALF_DAY = 12 * 60;

interface PlannerProps {
  plan: Plan;
  onChange: (plan: Plan) => void;
  onReset: () => void; // Back to right now
  onDone: () => void;
}

export function Planner({ plan, onChange, onReset, onDone }: PlannerProps) {
  const now = getNycNow();
  const isAfternoon = plan.minute >= HALF_DAY;
  const hour = Math.floor((plan.minute % HALF_DAY) / 60);
  const pastHour = plan.minute % 60;
  const setTime = (afternoon: boolean, newHour: number, minutes: number) =>
    onChange({ ...plan, minute: (afternoon ? HALF_DAY : 0) + newHour * 60 + minutes });

  return (
    <View style={styles.panel}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text role="heading" style={styles.heading}>
          When are you parking?
        </Text>
        <Text role="status" style={styles.summary}>
          {formatPlanRange(plan, now)}
        </Text>

        <Choices label="Day">
          {getDayOptions(now.day).map(({ day, label }) => (
            <Choice key={day} label={label} on={day === plan.day} onPress={() => onChange({ ...plan, day })} />
          ))}
        </Choices>

        <Choices label="Arrive">
          {HOURS.map((label, index) => (
            <Choice
              key={label}
              label={String(label)}
              name={formatMinute((isAfternoon ? HALF_DAY : 0) + index * 60)}
              sixth
              on={index === hour}
              onPress={() => setTime(isAfternoon, index, pastHour)}
            />
          ))}
        </Choices>
        <View style={styles.row}>
          <Choice label="AM" on={!isAfternoon} onPress={() => setTime(false, hour, pastHour)} />
          <Choice label="PM" on={isAfternoon} onPress={() => setTime(true, hour, pastHour)} />
          <View style={styles.space} />
          <Choice label=":00" on={pastHour === 0} onPress={() => setTime(isAfternoon, hour, 0)} />
          <Choice label=":30" on={pastHour === 30} onPress={() => setTime(isAfternoon, hour, 30)} />
        </View>

        <Choices label="Stay">
          {STAY_OPTIONS.map((durationMinutes) => (
            <Choice
              key={durationMinutes}
              label={formatDuration(durationMinutes)}
              quarter
              on={durationMinutes === plan.durationMinutes}
              onPress={() => onChange({ ...plan, durationMinutes })}
            />
          ))}
        </Choices>

        <Text style={styles.note}>
          Based on the usual weekly signs. Holidays, snow days and temporary signs aren't included.
        </Text>
      </ScrollView>
      <View style={styles.buttons}>
        <Pressable role="button" onPress={onReset} style={styles.button}>
          <Text style={styles.buttonText}>Back to now</Text>
        </Pressable>
        <Pressable role="button" onPress={onDone} style={[styles.button, styles.done]}>
          <Text style={[styles.buttonText, styles.doneText]}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View role="radiogroup" aria-label={label} style={styles.choices}>
        {children}
      </View>
    </View>
  );
}

interface ChoiceProps {
  label: string;
  name?: string; // For screen readers, if the label alone is unclear
  on: boolean;
  quarter?: boolean; // Four in a row
  sixth?: boolean; // Six in a row
  onPress: () => void;
}

function Choice({ label, name, on, quarter, sixth, onPress }: ChoiceProps) {
  return (
    <Pressable
      role="radio"
      aria-checked={on}
      aria-label={name ?? label}
      onPress={onPress}
      style={[styles.choice, quarter && styles.quarter, sixth && styles.sixth, on && styles.choiceOn]}
    >
      <Text style={styles.choiceText}>{label}</Text>
    </Pressable>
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
  content: { padding: 16, gap: 8 },
  heading: { color: colors.black, fontSize: 19, fontWeight: "800" },
  summary: { color: colors.black, fontSize: 15, fontWeight: "600" },
  label: { color: colors.gray, fontSize: 13, fontWeight: "600", marginBottom: 4 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  row: { flexDirection: "row", gap: 5 },
  space: { width: 10 },
  choice: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    height: 36,
    minWidth: 40,
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  quarter: { flexBasis: "22%" },
  sixth: { flexBasis: "14%" },
  choiceOn: { backgroundColor: colors.yellow },
  choiceText: { color: colors.black, fontSize: 14, fontWeight: "600" },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17 },
  buttons: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  button: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: 44,
    borderRadius: 11,
    backgroundColor: colors.surface,
  },
  buttonText: { color: colors.black, fontSize: 15, fontWeight: "700" },
  done: { backgroundColor: colors.black },
  doneText: { color: colors.white },
});
