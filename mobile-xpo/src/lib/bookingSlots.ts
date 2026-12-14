export type BookingSlot = {
  time: string;
  startAt: string;
  endAt: string;
  remaining: number;
  isFull: boolean;
  isPast: boolean;
};

export type BookableDateSummary = {
  date: string;
  dayOfWeek: number;
  isClosed: boolean;
  closedReason: string | null;
  openTime: string | null;
  closeTime: string | null;
  capacity: number;
};

export function bookableDatesToDateList(
  summaries: BookableDateSummary[],
  maxDates = 8,
): Date[] {
  const result: Date[] = [];
  for (const item of summaries) {
    if (item.isClosed) continue;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.date);
    if (!match) continue;
    result.push(
      new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
    );
    if (result.length >= maxDates) break;
  }
  return result;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildUpcomingBookableDates(
  settings: {
    operating_hours?: Array<{
      day_of_week: number;
      open_time: string;
      close_time: string;
      is_closed: boolean;
    }>;
    closed_days?: Array<{ date: string; reason?: string | null }>;
  } | null,
  maxDates = 8,
): Date[] {
  const result: Date[] = [];
  if (!settings) return result;
  for (let offset = 0; offset <= 21 && result.length < maxDates; offset += 1) {
    const candidate = new Date();
    candidate.setHours(0, 0, 0, 0);
    candidate.setDate(candidate.getDate() + offset);
    const closed = settings.closed_days?.some(
      (item) => new Date(item.date).toDateString() === candidate.toDateString(),
    );
    const hours = settings.operating_hours?.find(
      (item) => item.day_of_week === candidate.getDay(),
    );
    if (!closed && (!hours || !hours.is_closed)) {
      result.push(candidate);
    }
  }
  return result;
}
