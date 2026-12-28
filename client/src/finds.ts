import type { FindInfo, FindSweep, WeekTime } from "./api";
import { formatMinute } from "./format";
import { DAY_NAMES } from "./plan";

export const SIDES: Record<string, string> = { N: "north", S: "south", E: "east", W: "west" };

// When sweeping starts. The letters match the server's.
export const FIND_TIMES = [
  { letter: "n", label: "Night (12–6 AM)", spoken: "Night, 12 to 6 AM" },
  { letter: "e", label: "6–9 AM", spoken: "6 to 9 AM" },
  { letter: "m", label: "9–11 AM", spoken: "9 to 11 AM" },
  { letter: "d", label: "11 AM–12 PM", spoken: "11 AM to 12 PM" },
] as const;
export type FindTime = (typeof FIND_TIMES)[number]["letter"];

// What a curb's `when` must contain to be shown. null = show all.
export function toFindFilter(day: number | null, time: FindTime | null): string | null {
  return day === null && time === null ? null : `${day ?? ""}${time ?? ""}`;
}

const formatTime = ({ day, minute }: WeekTime) => `${DAY_NAMES[day]} ${formatMinute(minute)}`;

// "Mon 11:30 AM to 1 PM"
export function formatSweep({ day, startMinute, endMinute }: FindSweep): string {
  return `${DAY_NAMES[day]} ${formatMinute(startMinute)} to ${formatMinute(endMinute)}`;
}

// How to use a curb that's swept once a week, or a block to switch sides on
export function describeFind({ sides, swaps }: FindInfo): string[] {
  if (swaps.length === 0) {
    const { day, startMinute, endMinute } = sides[0]!.sweeps[0]!;
    const end = formatTime({ day, minute: endMinute });
    const next = formatTime({ day, minute: startMinute });
    return [`Park after ${end}, and no posted rule applies until the next ${next}.`];
  }
  return swaps.map(({ side, other, sweep, otherUntil, until }) => {
    const isWeekLater = until.day === sweep.day && until.minute === sweep.startMinute;
    return [
      `On the ${SIDES[side]} side? Before ${formatTime({ day: sweep.day, minute: sweep.startMinute })},`,
      `cross to the ${SIDES[other]} side. It isn't swept until ${formatTime(otherUntil)}.`,
      `After ${formatMinute(sweep.endMinute)} the ${SIDES[side]} side has just been swept, so cross back`,
      `and stay until ${isWeekLater ? "the next " : ""}${formatTime(until)}.`,
    ].join(" ");
  });
}
