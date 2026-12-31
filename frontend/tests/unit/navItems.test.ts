import { describe, it, expect } from "vitest";
import { isCurrentPage } from "@/components/navItems";

describe("isCurrentPage", () => {
  it("出撃（/）は、トップページにいるときだけ今いるページになる", () => {
    expect(isCurrentPage("/", "/")).toBe(true);
    expect(isCurrentPage("/garage", "/")).toBe(false);
  });

  it("下の階層のページも、親の行き先にいるとみなす", () => {
    expect(isCurrentPage("/garage", "/garage")).toBe(true);
    expect(isCurrentPage("/garage/engineering", "/garage")).toBe(true);
  });

  it("名前の前半が同じだけの別のページは含めない", () => {
    expect(isCurrentPage("/shopping", "/shop")).toBe(false);
  });
});
