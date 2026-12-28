import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import { REDIRECT_PARAM, resolveRedirectPath } from "@/utils/signInRedirect";

// パスだけを受け取るので、相対 URL の解決に使う origin は何でもよい。
const PLACEHOLDER_ORIGIN = "http://localhost";

interface SsoCallbackPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Google などの OAuth 認証後に戻ってくるコールバックページ */
export default async function SsoCallbackPage({ searchParams }: SsoCallbackPageProps) {
  const redirectUrl = (await searchParams)[REDIRECT_PARAM];
  const redirectPath = resolveRedirectPath(
    Array.isArray(redirectUrl) ? redirectUrl[0] : redirectUrl,
    PLACEHOLDER_ORIGIN
  );

  return (
    <div className="min-h-full bg-[#050505] flex items-center justify-center font-mono">
      <p className="text-[#00ff41]/60 animate-pulse">LOADING SYSTEM...</p>
      <AuthenticateWithRedirectCallback signInForceRedirectUrl={redirectPath} />
    </div>
  );
}
