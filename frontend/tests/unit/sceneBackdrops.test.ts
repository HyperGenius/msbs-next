import { describe, it, expect } from "vitest";
import DefaultBackdrop from "@/components/scene/DefaultBackdrop";
import SpaceBackdrop from "@/components/scene/SpaceBackdrop";
import { resolveBackdrop } from "@/components/scene/backdrops";

describe("resolveBackdrop", () => {
  const Solomon = () => null;

  it("戦域の絵があれば、環境の絵より優先する", () => {
    expect(resolveBackdrop(["solomon", "SPACE"], { solomon: Solomon, SPACE: SpaceBackdrop })).toBe(Solomon);
  });

  it("登録のない戦域は、環境の絵にする", () => {
    expect(resolveBackdrop(["new_theater", "SPACE"])).toBe(SpaceBackdrop);
  });

  it("戦域も環境も登録が無ければ、共通の絵にする", () => {
    expect(resolveBackdrop(["new_theater", "NEW_ENVIRONMENT"])).toBe(DefaultBackdrop);
    expect(resolveBackdrop(["constructor"])).toBe(DefaultBackdrop);
  });

  it("戦域の情報が無くても、共通の絵にする", () => {
    expect(resolveBackdrop([undefined, null])).toBe(DefaultBackdrop);
    expect(resolveBackdrop([])).toBe(DefaultBackdrop);
  });
});
