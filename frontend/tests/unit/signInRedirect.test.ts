import { describe, it, expect } from "vitest";
import { resolveRedirectPath } from "@/utils/signInRedirect";

const ORIGIN = "https://example.com";

describe("resolveRedirectPath", () => {
  it("同じサイトの URL は、クエリを残したパスにする", () => {
    expect(resolveRedirectPath("https://example.com/history?battle=abc", ORIGIN)).toBe(
      "/history?battle=abc",
    );
  });

  it("相対パスをそのまま使う", () => {
    expect(resolveRedirectPath("/history?battle=abc#top", ORIGIN)).toBe("/history?battle=abc#top");
  });

  it.each([
    ["未指定", null],
    ["空文字", ""],
    ["別サイト", "https://evil.test/history"],
    ["スキーム省略の別サイト", "//evil.test"],
    ["バックスラッシュの別サイト", "/\\evil.test"],
    ["// で始まるパス", "https://example.com//evil.test"],
    ["javascript スキーム", "javascript:alert(1)"],
    ["解釈できない URL", "http://["],
    ["ログイン画面自身", "/sign-in?redirect_url=/history"],
    ["OAuth のコールバック", "/sso-callback"],
  ])("%s はトップにする", (_, value) => {
    expect(resolveRedirectPath(value, ORIGIN)).toBe("/");
  });
});
