"use client";

import { ReactNode, useSyncExternalStore } from "react";
import {
  ClerkProvider as MockClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  useAuth as useMockAuth,
  UserButton,
  useUser as useMockUser,
} from "../../../.storybook/mocks/clerk";

/** 撮影用の `@clerk/nextjs`。Clerk に接続せず、ログイン済みの画面を描画する。 */

const USER = { id: "user_ui_shots", fullName: "テストパイロット" };

const subscribe = () => () => {};
const isSignedOut = () => "__uiShotsSignedOut" in window;

export function ClerkProvider({ children }: { children: ReactNode }) {
  const signedOut = useSyncExternalStore(subscribe, isSignedOut, () => false);
  return <MockClerkProvider user={signedOut ? null : USER}>{children}</MockClerkProvider>;
}

/**
 * ブラウザでの準備が終わったか。
 * ログアウトの指定はサーバーでは分からない。終わる前にログイン済みと答えると、ログイン画面が別の画面へ転送する。
 */
const useIsReady = () => useSyncExternalStore(subscribe, () => true, () => false);

export function useAuth() {
  const auth = useMockAuth();
  const isLoaded = useIsReady();
  return { ...auth, isLoaded, isSignedIn: isLoaded && auth.isSignedIn };
}

export function useUser() {
  const user = useMockUser();
  const isLoaded = useIsReady();
  return { ...user, isLoaded, isSignedIn: isLoaded && user.isSignedIn };
}

// signIn・signUp が undefined なら、呼び出し側は送信処理を行わない。
export const useSignIn = () => ({ isLoaded: useIsReady(), signIn: undefined, setActive: undefined });
export const useSignUp = () => ({ isLoaded: useIsReady(), signUp: undefined, setActive: undefined });
export const AuthenticateWithRedirectCallback = () => null;

export { SignedIn, SignedOut, SignInButton, UserButton };
