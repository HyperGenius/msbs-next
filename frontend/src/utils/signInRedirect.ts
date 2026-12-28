/* frontend/src/utils/signInRedirect.ts */

/** ログイン後の戻り先を渡すクエリ名。Clerk のミドルウェアが付ける名前に合わせる。 */
export const REDIRECT_PARAM = "redirect_url";

const DEFAULT_PATH = "/";

/**
 * ログイン後に戻るパスを返す。
 * 別サイトの URL とログイン画面自身は、トップに置き換える。
 */
export function resolveRedirectPath(redirectUrl: string | null | undefined, origin: string): string {
  if (!redirectUrl) return DEFAULT_PATH;
  let url: URL;
  try {
    url = new URL(redirectUrl, origin);
  } catch {
    return DEFAULT_PATH;
  }
  if (url.origin !== origin) return DEFAULT_PATH;
  // `//` で始まるパスは、遷移時に別サイトの URL として解釈される。
  if (url.pathname.startsWith("//")) return DEFAULT_PATH;
  if (/^\/(sign-in|sso-callback)(\/|$)/.test(url.pathname)) return DEFAULT_PATH;
  return `${url.pathname}${url.search}${url.hash}`;
}
