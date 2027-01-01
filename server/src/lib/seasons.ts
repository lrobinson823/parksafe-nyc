// Rules that apply only part of the year: "NO PARKING MAY 15 - SEPT 30 ..."

export interface MonthDay {
  month: number; // 1 = January
  day: number;
}

// Both ends included. Can wrap around the new year: OCT 1 - APRIL 30
export interface Season {
  from: MonthDay;
  to: MonthDay;
}

const toNumber = ({ month, day }: MonthDay) => month * 100 + day;

// date: "2027-07-04", a date in NYC
export function isInSeason({ from, to }: Season, date: string): boolean {
  const [, month, day] = date.split("-").map(Number);
  const value = toNumber({ month: month!, day: day! });
  return toNumber(from) <= toNumber(to)
    ? toNumber(from) <= value && value <= toNumber(to)
    : value >= toNumber(from) || value <= toNumber(to);
}
