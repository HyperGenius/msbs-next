"use client";

import { ReactNode, useSyncExternalStore } from "react";
import {
  ClerkProvider as MockClerkProvider,
  SignedIn,
  SignedOut,
  SignInButton,
  useAuth,
  UserButton,
  useUser,
} from "../../../.storybook/mocks/clerk";

/** 撮影用の `@clerk/nextjs`。Clerk に接続せず、ログイン済みの画面を描画する。 */

const USER = { id: "user_ui_shots", fullName: "テストパイロット" };

const subscribe = () => () => {};
const isSignedOut = () => "__uiShotsSignedOut" in window;

export function ClerkProvider({ children }: { children: ReactNode }) {
  const signedOut = useSyncExternalStore(subscribe, isSignedOut, () => false);
  return <MockClerkProvider user={signedOut ? null : USER}>{children}</MockClerkProvider>;
}

// signIn・signUp が undefined なら、呼び出し側は送信処理を行わない。
export const useSignIn = () => ({ isLoaded: true, signIn: undefined, setActive: undefined });
export const useSignUp = () => ({ isLoaded: true, signUp: undefined, setActive: undefined });
export const AuthenticateWithRedirectCallback = () => null;

export { SignedIn, SignedOut, SignInButton, useAuth, UserButton, useUser };
