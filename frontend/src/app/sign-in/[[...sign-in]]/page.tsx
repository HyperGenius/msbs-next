"use client";

import Link from "next/link";
import { SciFiPanel, SciFiHeading, SciFiInput, SciFiButton } from "@/components/ui";
import GameTitle from "@/components/GameTitle";
import { ErrorBanner } from "@/app/onboarding/_components/ErrorBanner";
import { useSignInFlow } from "./_hooks/useSignInFlow";

export default function SignInPage() {
  const {
    isLoaded,
    phase,
    setPhase,
    identifier,
    setIdentifier,
    password,
    setPassword,
    otpCode,
    setOtpCode,
    error,
    isSubmitting,
    handleSubmit,
    handleVerify,
    handleGoogle,
  } = useSignInFlow();

  if (!isLoaded) {
    return (
      <div className="min-h-full bg-[#050505] flex items-center justify-center font-mono">
        <p className="text-[#00ff41]/60 animate-pulse">LOADING SYSTEM...</p>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#050505] flex flex-col items-center justify-center gap-8 px-4 py-12 font-mono">
      <GameTitle />
      <SciFiPanel variant="primary" className="max-w-md w-full p-8">
        <div className="mb-6 text-center">
          <SciFiHeading level={2} variant="accent" className="border-l-0 pl-0 text-center">
            SYSTEM LOGIN
          </SciFiHeading>
          <p className="text-[#00ff41]/60 text-sm mt-2">
            &gt; Authenticate to access the simulator_
          </p>
        </div>

        <div className="space-y-4">
          <ErrorBanner message={error} />

          {phase === "credentials" ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
            >
              <SciFiButton
                type="button"
                variant="accent"
                className="w-full"
                onClick={handleGoogle}
                disabled={isSubmitting}
              >
                CONTINUE WITH GOOGLE
              </SciFiButton>

              <div className="flex items-center gap-3 text-[#00ff41]/40 text-xs">
                <span className="h-px flex-1 bg-[#00ff41]/20" />
                OR
                <span className="h-px flex-1 bg-[#00ff41]/20" />
              </div>

              <SciFiInput
                label="Email / Username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                disabled={isSubmitting}
              />
              <SciFiInput
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={isSubmitting}
              />
              <SciFiButton type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? "AUTHENTICATING..." : "LOGIN"}
              </SciFiButton>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                handleVerify();
              }}
            >
              <p className="text-[#00ff41]/60 text-sm">
                &gt; 登録メールアドレスに認証コードを送信しました
              </p>
              <SciFiInput
                label="Verification Code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                disabled={isSubmitting}
              />
              <SciFiButton type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? "VERIFYING..." : "VERIFY"}
              </SciFiButton>
              <button
                type="button"
                className="w-full text-sm text-[#00f0ff] hover:text-[#00f0ff]/80"
                onClick={() => setPhase("credentials")}
              >
                &lt; BACK
              </button>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-[#00ff41]/60">
          アカウントをお持ちでない方は{" "}
          <Link href="/sign-up" className="text-[#00f0ff] hover:text-[#00f0ff]/80">
            SIGN UP
          </Link>
        </p>
      </SciFiPanel>
    </div>
  );
}
