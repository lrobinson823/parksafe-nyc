import type { FindInfo, FindSweep, WeekTime } from "./api";
import { formatMinute } from "./format";
import { DAY_NAMES } from "./plan";

export const SIDES: Record<string, string> = { N: "north", S: "south", E: "east", W: "west" };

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
