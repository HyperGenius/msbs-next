import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../../next.config";

afterEach(() => vi.unstubAllEnvs());

describe("next.config の Clerk モック", () => {
  it("撮影用の next dev でだけ差し替える", () => {
    vi.stubEnv("UI_SHOTS", "1");
    expect(config(PHASE_DEVELOPMENT_SERVER).turbopack?.resolveAlias).toHaveProperty("@clerk/nextjs");
  });

  it.each([PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER])("%s では UI_SHOTS=1 でも差し替えない", (phase) => {
    vi.stubEnv("UI_SHOTS", "1");
    expect(config(phase).turbopack).toBeUndefined();
  });

  it("通常の next dev では差し替えない", () => {
    vi.stubEnv("UI_SHOTS", "");
    expect(config(PHASE_DEVELOPMENT_SERVER).turbopack).toBeUndefined();
  });
});
