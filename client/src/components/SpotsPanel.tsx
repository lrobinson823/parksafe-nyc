import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Destination, Spot, Spots, Sweep, WeekTime } from "../api";
import { SIDES } from "../finds";
import { formatStreet, formatWeekTime } from "../format";
import {
  addMinutes,
  DAY_NAMES,
  formatDuration,
  formatPlan,
  getDayOptions,
  getNycNow,
  STAY_OPTIONS,
  type SweepDay,
  type Plan,
} from "../plan";
import {
  describeSpot,
  EARLY_OPTIONS,
  feetToWalk,
  formatShare,
  getBetterArrival,
  getShare,
  WALK_OPTIONS,
} from "../spots";
import { colors } from "../theme";
import { ArrivalChart } from "./ArrivalChart";
import { Directions } from "./Directions";



interface SpotsPanelProps {
  destination: Destination;
  plan: Plan;
  sweepDay: SweepDay | null; // null = at the plan's time
  sweeps: Sweep[] | "error" | null; // On those days. null = loading
  earlyMinutes: number; // How long before sweeping ends to arrive
  walkMinutes: number;
  spots: Spots | "error" | null; // null = loading
  onChangeWalk: (minutes: number) => void;
  onChangeSweepDay: (sweepDay: SweepDay | null) => void;
  onChangeEarly: (minutes: number) => void;
  onChangeStay: (minutes: number) => void;
  onPickTime: (start: WeekTime) => void;
  onOpenPlanner: () => void;
  onSelect: (spot: Spot) => void;
}

export function SpotsPanel(props: SpotsPanelProps) {
  const { destination, plan, sweepDay, sweeps, earlyMinutes, walkMinutes, spots } = props;
  const { onChangeWalk, onChangeSweepDay, onChangeEarly, onChangeStay, onOpenPlanner } = props;
  const hasFailed = spots === "error" || sweeps === "error";
  const isLoading = !hasFailed && (!spots || (sweepDay !== null && !sweeps));
  const ready = hasFailed || isLoading ? null : spots;
  return (
    <View style={styles.panel}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.kicker}>Parking near</Text>
        <Text role="heading" style={styles.heading}>
          {destination.name}
        </Text>
        {destination.area !== "" && <Text style={styles.area}>{destination.area}</Text>}
        <Directions to={destination} label={destination.name} />

        <Choices label="When" name="When you can go">
          <Choice label="Set time" on={sweepDay === null} onPress={() => onChangeSweepDay(null)} />
          <Choice
            label="Set day"
            on={typeof sweepDay === "number"}
            onPress={() => onChangeSweepDay(plan.day)}
          />
          <Choice
            label="All week"
            on={sweepDay === "week"}
            onPress={() => onChangeSweepDay("week")}
          />
        </Choices>
        <Text style={styles.explanation}>{explain(sweepDay)}</Text>
        {typeof sweepDay === "number" && (
          <Choices label="Day">
            {getDayOptions(getNycNow().day).map(({ day, label }) => (
              <Choice key={day} label={label} on={day === sweepDay} onPress={() => onChangeSweepDay(day)} />
            ))}
          </Choices>
        )}
        {ready && sweeps && sweeps !== "error" && <SweepAnswer {...props} sweeps={sweeps} />}
        {sweepDay === null ? (
          <View style={styles.row}>
            <Text style={styles.label}>Park at</Text>
            <Pressable role="button" onPress={onOpenPlanner} style={styles.when}>
              <Text style={styles.whenText}>{formatPlan(plan)}</Text>
              <Text style={styles.change}>Change</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Choices label="Early" name="How long before sweeping ends to arrive">
              {EARLY_OPTIONS.map((minutes) => (
                <Choice
                  key={minutes}
                  label={`${minutes} min`}
                  name={`Arrive ${minutes} minutes early`}
                  on={minutes === earlyMinutes}
                  onPress={() => onChangeEarly(minutes)}
                />
              ))}
            </Choices>
            <Choices label="Stay">
              {STAY_OPTIONS.map((minutes) => (
                <Choice
                  key={minutes}
                  label={formatDuration(minutes)}
                  quarter
                  on={minutes === plan.durationMinutes}
                  onPress={() => onChangeStay(minutes)}
                />
              ))}
            </Choices>
          </>
        )}
        <Choices label="Walk" name="Longest walk">
          {WALK_OPTIONS.map((minutes) => (
            <Choice
              key={minutes}
              label={`${minutes} min`}
              name={`Up to ${minutes} minutes`}
              on={minutes === walkMinutes}
              onPress={() => onChangeWalk(minutes)}
            />
          ))}
        </Choices>

        {isLoading && (
          <Text role="status" style={styles.body}>
            Reading the signs around here…
          </Text>
        )}
        {hasFailed && (
          <Text role="status" style={styles.body}>
            Couldn't load the parking rules. Try again in a moment.
          </Text>
        )}
        {ready && sweeps && sweeps !== "error" && <SweepTimes {...props} sweeps={sweeps} />}
        {ready && !sweeps && <ExactTime {...props} spots={ready} />}
        {ready && (!sweeps || ready.spots.length > 0) && <SpotList {...props} spots={ready} />}
      </ScrollView>
    </View>
  );
}

// What the chosen "When" option does
function explain(sweepDay: SweepDay | null): string {
  if (sweepDay === null) {
    return "Know when you'll arrive? See where the signs let you park nearby at that time. This only checks the rules, like street sweeping and meters. We can't tell if a space will be open.";
  }
  const when = sweepDay === "week" ? "Any day works? See every time" : "Know the day, not the time? See when";
  return `${when} street sweeping ends nearby. It clears whole blocks, so arrive just before for a better chance at a space.`;
}

function Choices({ label, name, children }: { label: string; name?: string; children: ReactNode }) {
  return (
    <View role="radiogroup" aria-label={name ?? label} style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.choices}>{children}</View>
    </View>
  );
}

interface ChoiceProps {
  label: string;
  name?: string; // For screen readers, if the label alone is unclear
  on: boolean;
  quarter?: boolean; // Four in a row
  detail?: string; // Small, after the label
  onPress: () => void;
}

function Choice({ label, name, on, quarter, detail, onPress }: ChoiceProps) {
  return (
    <Pressable
      role="radio"
      aria-checked={on}
      aria-label={name ?? label}
      onPress={onPress}
      style={[styles.choice, quarter && styles.quarter, on && styles.choiceOn]}
    >
      <Text style={styles.choiceText}>
        {label}
        {detail && <Text style={styles.choiceDetail}> {detail}</Text>}
      </Text>
    </Pressable>
  );
}

// For one arrival time
function ExactTime({ plan, spots, onPickTime }: SpotsPanelProps & { spots: Spots }) {
  const current = spots.arrivals.find(
    ({ start }) => start.day === plan.day && start.minute === plan.minute,
  );
  const share = current ? getShare(current) : 0;
  const better = getBetterArrival(spots.arrivals, plan);
  const stay = formatDuration(plan.durationMinutes);
  return (
    <>
      <Text role="status" style={styles.summary}>
        {share > 0
          ? `The signs allow a ${stay} stay on ${formatShare(share)} of nearby curb`
          : `The signs don't allow a ${stay} stay nearby at this time`}
      </Text>
      {better && (
        <Pressable role="button" onPress={() => onPickTime(better.start)} style={styles.tip}>
          <Text style={styles.tipTitle}>Park at {formatWeekTime(better.start, plan)} instead</Text>
          <Text style={styles.tipText}>{formatShare(getShare(better))} of nearby curb is open then</Text>
        </Pressable>
      )}
      {spots.arrivals.some((arrival) => getShare(arrival) > 0) ? (
        <ArrivalChart arrivals={spots.arrivals} start={plan} onSelect={onPickTime} />
      ) : (
        <Text style={styles.body}>Nothing opens up in the next hours either. Try a longer walk.</Text>
      )}
    </>
  );
}

const findPicked = (sweeps: Sweep[], plan: Plan) =>
  sweeps.find(
    ({ ends, suspendedFor }) =>
      !suspendedFor && ends.day === plan.day && ends.minute === plan.minute,
  );

// When to be there, to get a space as soon as street sweeping ends
function SweepAnswer(props: SpotsPanelProps & { sweeps: Sweep[] }) {
  const { plan, sweepDay, sweeps, walkMinutes, earlyMinutes, onChangeSweepDay } = props;
  const isWeek = sweepDay === "week";
  const picked = findPicked(sweeps, plan);
  const arrive = picked && addMinutes(picked.ends, -earlyMinutes);
  const holidays = new Map(
    sweeps.flatMap(({ ends, suspendedFor }) => (suspendedFor ? [[ends.day, suspendedFor]] : [])),
  );
  return (
    <>
      {picked && arrive ? (
        <View role="status" style={styles.tip}>
          <Text style={styles.tipTitle}>
            Arrive {DAY_NAMES[arrive.day]} {formatWeekTime(arrive)}
          </Text>
          <Text style={styles.tipText}>
            Sweeping ends at {formatWeekTime(picked.ends)} on {picked.blockSides}{" "}
            {picked.blockSides === 1 ? "side of a block" : "sides of blocks"} nearby
          </Text>
        </View>
      ) : (
        <>
          <Text role="status" style={styles.summary}>
            {isWeek ? "No sweeping found this week" : `No sweeping found ${formatDay(sweepDay)}`}
          </Text>
          <Text style={styles.body}>
            No sweeping that leaves room for {formatDuration(plan.durationMinutes)} ends within a{" "}
            {walkMinutes} min walk. Try a longer walk{isWeek ? " or a shorter stay" : ", or another day"}.
          </Text>
          {!isWeek && (
            <Pressable role="button" onPress={() => onChangeSweepDay("week")} style={styles.tip}>
              <Text style={styles.tipTitle}>See all week</Text>
            </Pressable>
          )}
        </>
      )}
      {[...holidays].map(([day, holiday]) => (
        <Text key={day} style={styles.body}>
          No sweeping {formatDay(day)}: {holiday}.
        </Text>
      ))}
    </>
  );
}

// Every time sweeping ends, to pick another one
function SweepTimes({ plan, sweeps, onPickTime }: SpotsPanelProps & { sweeps: Sweep[] }) {
  const running = sweeps.filter(({ suspendedFor }) => !suspendedFor);
  const picked = findPicked(sweeps, plan);
  const days = [...new Set(running.map(({ ends }) => ends.day))];
  return (
    <>
      {running.length > 1 && (
        <View style={styles.sweeps}>
          <Text style={styles.listTitle}>Sweeping ends at</Text>
          {days.map((day) => (
            <Choices key={day} label={DAY_NAMES[day]!}>
              {running
                .filter(({ ends }) => ends.day === day)
                .map((sweep) => (
                  <Choice
                    key={sweep.ends.minute}
                    label={formatWeekTime(sweep.ends)}
                    detail={`${sweep.blockSides}`}
                    name={`${DAY_NAMES[day]} ${formatWeekTime(sweep.ends)}, ${sweep.blockSides} sides of blocks`}
                    on={sweep === picked}
                    onPress={() => onPickTime(sweep.ends)}
                  />
                ))}
            </Choices>
          ))}
          <Text style={styles.between}>Small number: how many sides of blocks open up</Text>
        </View>
      )}
      {picked && (
        <Text style={styles.body}>
          Don't park before sweeping ends. You can get a ticket even if you stay in the car or the
          sweeper has passed.
        </Text>
      )}
    </>
  );
}

// "today", "on Mon"
function formatDay(day: SweepDay | null): string {
  return day === getNycNow().day ? "today" : `on ${DAY_NAMES[Number(day)]}`;
}

function SpotList({ plan, sweepDay, spots, onSelect }: SpotsPanelProps & { spots: Spots }) {
  return (
    <>
      {spots.spots.length > 0 && (
        <Text style={styles.listTitle}>
          Closest first, {sweepDay === null ? "for" : "once sweeping ends"} {DAY_NAMES[plan.day]} {formatWeekTime(plan)}
        </Text>
      )}
      {spots.spots.map((spot) => (
        <SpotRow
          key={[spot.point.latitude, spot.point.longitude].join()}
          spot={spot}
          plan={plan}
          onPress={() => onSelect(spot)}
        />
      ))}
      <Text style={styles.note}>
        This is what the signs allow, not which spaces are empty: we can't see parked cars.
        Driveways, temporary signs and snow days aren't included. The posted sign always
        takes priority.
      </Text>
    </>
  );
}

function SpotRow({ spot, plan, onPress }: { spot: Spot; plan: Plan; onPress: () => void }) {
  const walk = feetToWalk(spot.walkFeet);
  const color = spot.status === "paid" ? colors.paid : colors.inactive;
  return (
    <Pressable role="button" onPress={onPress} style={styles.spot}>
      <View style={[styles.mark, { backgroundColor: color }]} />
      <View style={styles.spotText}>
        <Text style={styles.street}>
          {formatStreet(spot.street)}, {SIDES[spot.side] ?? spot.side} side
        </Text>
        <Text style={styles.between}>
          {formatStreet(spot.from)} to {formatStreet(spot.to)}
        </Text>
        <Text style={styles.detail}>{describeSpot(spot, plan)}</Text>
        <Text style={styles.detail}>
          {walk} min walk, there by {formatWeekTime(addMinutes(plan, walk))}
        </Text>
      </View>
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
  kicker: { color: colors.gray, fontSize: 13, fontWeight: "600", marginBottom: -6 },
  heading: { color: colors.black, fontSize: 19, fontWeight: "800" },
  area: { color: colors.gray, fontSize: 13, marginTop: -6 },
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  label: { width: 52, color: colors.gray, fontSize: 13, fontWeight: "600" },
  when: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: colors.yellow,
  },
  whenText: { color: colors.black, fontSize: 14, fontWeight: "700" },
  change: { color: colors.black, fontSize: 13, textDecorationLine: "underline" },
  choices: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 5 },
  quarter: { flexBasis: "22%" },
  choice: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    height: 38,
    paddingHorizontal: 3,
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  choiceOn: { backgroundColor: colors.yellow },
  choiceText: { color: colors.black, fontSize: 14, fontWeight: "600" },
  body: { color: colors.black, fontSize: 15, lineHeight: 21 },
  summary: { color: colors.black, fontSize: 16, fontWeight: "700", marginTop: 4 },
  tip: { borderRadius: 10, backgroundColor: colors.black, paddingHorizontal: 14, paddingVertical: 10 },
  tipTitle: { color: colors.yellow, fontSize: 15, fontWeight: "700" },
  tipText: { color: colors.white, fontSize: 13 },
  sweeps: { gap: 5 },
  choiceDetail: { color: colors.gray, fontSize: 12, fontWeight: "500" },
  explanation: { color: colors.gray, fontSize: 13, lineHeight: 18 },
  listTitle: { color: colors.gray, fontSize: 13, fontWeight: "600", marginTop: 6 },
  spot: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  mark: { width: 5, borderRadius: 2 },
  spotText: { flex: 1, gap: 1 },
  street: { color: colors.black, fontSize: 15, fontWeight: "700" },
  between: { color: colors.gray, fontSize: 13 },
  detail: { color: colors.black, fontSize: 14 },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17, marginTop: 6 },
});
