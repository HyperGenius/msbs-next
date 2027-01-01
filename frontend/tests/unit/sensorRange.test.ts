import { describe, expect, it } from "vitest";
import { getBoostedSensorRange } from "@/utils/sensorRange";

describe("getBoostedSensorRange", () => {
  it("改造の割合を掛ける", () => {
    expect(getBoostedSensorRange({ sensor_range: 1000, sensor_range_bonus: 15 })).toBeCloseTo(1150);
  });

  it("改造の値が無い過去の戦闘では、素の値を返す", () => {
    expect(getBoostedSensorRange({ sensor_range: 800 })).toBe(800);
  });

  it("索敵範囲が無ければ undefined を返す", () => {
    expect(getBoostedSensorRange({})).toBeUndefined();
  });
});
