import type { MobileSuit } from "@/types/battle";

/** 改造を含む索敵範囲 (m)。backend の `boosted_sensor_range()` と同じ計算 */
export function getBoostedSensorRange(
  suit: Pick<MobileSuit, "sensor_range" | "sensor_range_bonus">
): number | undefined {
  if (suit.sensor_range === undefined) return undefined;
  return suit.sensor_range * (1 + (suit.sensor_range_bonus ?? 0) / 100);
}
