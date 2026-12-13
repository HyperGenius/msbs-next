import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

/** Google などの OAuth 認証後に戻ってくるコールバックページ */
export default function SsoCallbackPage() {
  return (
    <div className="min-h-full bg-[#050505] flex items-center justify-center font-mono">
      <p className="text-[#00ff41]/60 animate-pulse">LOADING SYSTEM...</p>
      <AuthenticateWithRedirectCallback />
    </div>
  );
}
