import { describe, expect, it } from "vitest";
import { enRecoveryHint } from "@/lib/enRecovery";

describe("enRecoveryHint", () => {
  it("毎秒の値を 100 秒あたりにする", () => {
    expect(enRecoveryHint(2)).toBe("100秒あたり 200");
    expect(enRecoveryHint(100)).toBe("100秒あたり 10,000");
  });

  it("0 も表示する", () => {
    expect(enRecoveryHint(0)).toBe("100秒あたり 0");
  });

  it.each([NaN, undefined, -1, 1.5, "2"])("保存できない値 %s は表示しない", (value) => {
    expect(enRecoveryHint(value)).toBeNull();
  });
});
