/** The last time this day of the week and this hour came, on the PC's clock (0: Sunday). */
export function lastWeekly(now: Date, day: number, hour: number): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour);
  d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
  if (d > now) d.setDate(d.getDate() - 7);
  return d;
}
