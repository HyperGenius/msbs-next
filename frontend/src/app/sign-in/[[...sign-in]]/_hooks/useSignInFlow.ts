"use client";

import { useState, useEffect } from "react";
import { useSignIn, useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

/** ログインフォームの段階（認証情報入力 → 追加認証コード入力） */
export type SignInPhase = "credentials" | "verify";

/**
 * ログイン画面の状態とイベントハンドラを管理するカスタムフック
 * Clerk の useSignIn で、パスワード認証・Google OAuth・メールコードによる追加認証を扱う
 */
export function useSignInFlow() {
  const { isLoaded, signIn, setActive } = useSignIn();
  const { isSignedIn } = useAuth();
  const router = useRouter();

  const [phase, setPhase] = useState<SignInPhase>("credentials");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /** ログイン済みの場合はトップへ戻す */
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace("/");
    }
  }, [isLoaded, isSignedIn, router]);

  /** Clerk のエラーから表示用メッセージを取り出す */
  const toMessage = (err: unknown, fallback: string) => {
    const clerkErr = err as { errors?: { longMessage?: string; message?: string }[] };
    const first = clerkErr?.errors?.[0];
    return first?.longMessage ?? first?.message ?? (err instanceof Error ? err.message : fallback);
  };

  /** 追加認証が必要な場合に、メールへ認証コードを送って verify フェーズへ進む */
  const startVerification = async () => {
    if (!signIn) return;
    if (signIn.status === "needs_second_factor") {
      await signIn.prepareSecondFactor({ strategy: "email_code" });
    } else {
      await signIn.prepareFirstFactor({
        strategy: "email_code",
        emailAddressId: signIn.supportedFirstFactors?.find((f) => f.strategy === "email_code")
          ?.emailAddressId as string,
      });
    }
    setPhase("verify");
  };

  /** 認証情報で signIn を進め、完了していればセッションを確立してトップへ遷移する */
  const finish = async (status: string | null, sessionId: string | null) => {
    if (status === "complete" && sessionId && setActive) {
      await setActive({ session: sessionId });
      router.replace("/");
      return;
    }
    await startVerification();
  };

  /** メール/ユーザー名 + パスワードでログインする */
  const handleSubmit = async () => {
    setError(null);
    if (!identifier.trim() || !password) {
      setError("メールアドレス（またはユーザー名）とパスワードを入力してください");
      return;
    }
    if (!signIn) return;

    setIsSubmitting(true);
    try {
      const result = await signIn.create({ identifier: identifier.trim(), password });
      await finish(result.status, result.createdSessionId);
    } catch (err: unknown) {
      setError(toMessage(err, "ログインに失敗しました"));
    } finally {
      setIsSubmitting(false);
    }
  };

  /** 追加認証コードを検証してログインを完了する */
  const handleVerify = async () => {
    setError(null);
    if (!otpCode.trim()) {
      setError("認証コードを入力してください");
      return;
    }
    if (!signIn) return;

    setIsSubmitting(true);
    try {
      const code = otpCode.trim();
      const result =
        signIn.status === "needs_second_factor"
          ? await signIn.attemptSecondFactor({ strategy: "email_code", code })
          : await signIn.attemptFirstFactor({ strategy: "email_code", code });
      if (result.status === "complete" && result.createdSessionId && setActive) {
        await setActive({ session: result.createdSessionId });
        router.replace("/");
      } else {
        setError("認証が完了しませんでした。もう一度お試しください。");
      }
    } catch (err: unknown) {
      setError(toMessage(err, "認証コードの検証に失敗しました"));
    } finally {
      setIsSubmitting(false);
    }
  };

  /** Google アカウントでログインする（/sso-callback 経由で戻る） */
  const handleGoogle = async () => {
    setError(null);
    if (!signIn) return;
    try {
      await signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: "/sso-callback",
        redirectUrlComplete: "/",
      });
    } catch (err: unknown) {
      setError(toMessage(err, "Google ログインに失敗しました"));
    }
  };

  return {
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
  };
}
