const MAPUTO_TIME_ZONE = "Africa/Maputo";
const MAPUTO_UTC_OFFSET_HOURS = 2;

export interface MaputoMonthRange {
  key: string;
  year: number;
  month: number;
  start: Date;
  end: Date;
  lastMoment: Date;
  label: string;
}

export function getCurrentMaputoMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: MAPUTO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;

  if (!year || !month) {
    throw new Error("Unable to determine the current Maputo month");
  }

  return `${year}-${month}`;
}

export function getMaputoMonthRange(key: string): MaputoMonthRange | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || month < 1 || month > 12) return null;

  const start = new Date(
    Date.UTC(year, month - 1, 1, -MAPUTO_UTC_OFFSET_HOURS),
  );
  const end = new Date(Date.UTC(year, month, 1, -MAPUTO_UTC_OFFSET_HOURS));

  return {
    key,
    year,
    month,
    start,
    end,
    lastMoment: new Date(end.getTime() - 1),
    label: new Intl.DateTimeFormat("pt-PT", {
      timeZone: MAPUTO_TIME_ZONE,
      month: "long",
      year: "numeric",
    }).format(start),
  };
}
