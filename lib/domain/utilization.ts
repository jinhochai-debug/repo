export type LoadBand = "leave" | "anomaly" | "slack" | "ok" | "overload";

export type Utilization = {
  rate: number | null;
  band: LoadBand;
};

export function utilizationOf(loadHours: number, capacityHours: number): Utilization {
  if (capacityHours <= 0) {
    return { rate: null, band: loadHours <= 0 ? "leave" : "anomaly" };
  }
  const rate = loadHours / capacityHours;
  if (rate < 0.7 - 1e-9) return { rate, band: "slack" };
  if (rate <= 1 + 1e-9) return { rate, band: "ok" };
  return { rate, band: "overload" };
}

/** Sum of loads over sum of capacities. Not the average of weekly rates. */
export function aggregateRate(rows: { load: number; capacity: number }[]): number | null {
  let load = 0;
  let capacity = 0;
  for (const row of rows) {
    if (row.capacity <= 0) continue;
    load += row.load;
    capacity += row.capacity;
  }
  if (capacity <= 0) return null;
  return load / capacity;
}

export function pickBusiestWeek(
  rows: { weekStart: string; load: number; capacity: number }[],
): { weekStart: string; rate: number; load: number } | null {
  let best: { weekStart: string; rate: number; load: number } | null = null;
  for (const row of rows) {
    if (row.capacity <= 0) continue;
    const rate = row.load / row.capacity;
    if (
      !best ||
      rate > best.rate + 1e-9 ||
      (Math.abs(rate - best.rate) <= 1e-9 && row.load > best.load)
    ) {
      best = { weekStart: row.weekStart, rate, load: row.load };
    }
  }
  return best;
}
