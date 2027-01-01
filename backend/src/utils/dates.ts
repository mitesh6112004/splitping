// Use ISO calendar days in India. Lexicographic ordering matches date ordering.
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});

export function localDay(date = new Date()) {
  return calendar.format(date);
}

export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function dateRange(period: unknown, from: unknown, to: unknown) {
  if (period === "custom") {
    if (!validDay(from) || !validDay(to) || from > to) return null;
    return { from, to };
  }
  if (from !== undefined || to !== undefined) return null;
  const today = localDay();
  if (period === "all") return { from: null, to: null };
  if (period === "today") return { from: today, to: today };
  if (period === "month") return { from: today.slice(0, 7) + "-01", to: today };
  if (period === "year") return { from: today.slice(0, 4) + "-01-01", to: today };
  if (period === "week") {
    const monday = new Date(today);
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return { from: monday.toISOString().slice(0, 10), to: today };
  }
  return null;
}
