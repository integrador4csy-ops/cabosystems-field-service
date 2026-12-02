export interface LocationHistorySnapshot {
  capturedAt: number;
  latitude?: number;
  longitude?: number;
  heading?: number | null;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function headingDeltaDegrees(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

/** History cadence combines time with distance/turn triggers to capture corners cleanly. */
export function shouldRecordLocationHistory(
  previous: number | LocationHistorySnapshot | undefined,
  capturedAt: number,
  speedKmH: number,
  current?: { latitude?: number; longitude?: number; heading?: number | null }
): boolean {
  if (!Number.isFinite(capturedAt)) return false;
  if (previous === undefined) return true;

  const prevTime = typeof previous === 'number' ? previous : previous.capturedAt;
  if (!Number.isFinite(prevTime)) return true;
  if (capturedAt <= prevTime) return false;

  const elapsed = capturedAt - prevTime;
  const baseInterval = speedKmH >= 5 ? 15_000 : speedKmH >= 2.5 ? 30_000 : 120_000;
  if (elapsed >= baseInterval) return true;

  // Capture sharp turns and longer stretches while driving/walking cleanly (>= 6s cooldown)
  if (
    typeof previous !== 'number' &&
    speedKmH >= 5 &&
    elapsed >= 6_000 &&
    Number.isFinite(previous.latitude) &&
    Number.isFinite(previous.longitude) &&
    Number.isFinite(current?.latitude) &&
    Number.isFinite(current?.longitude)
  ) {
    const distance = haversineMeters(
      previous.latitude!,
      previous.longitude!,
      current!.latitude!,
      current!.longitude!
    );
    if (distance >= 70) return true;

    if (
      typeof previous.heading === 'number' &&
      Number.isFinite(previous.heading) &&
      typeof current?.heading === 'number' &&
      Number.isFinite(current.heading) &&
      distance >= 30 &&
      headingDeltaDegrees(previous.heading, current.heading) >= 25
    ) {
      return true;
    }
  }

  return false;
}
