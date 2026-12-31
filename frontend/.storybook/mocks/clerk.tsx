import React, { createContext, useContext } from 'react';

// ストーリーの parameters.clerk.user で渡すユーザー情報。
type MockClerkUser = {
  id: string;
  fullName?: string;
  imageUrl?: string;
};

// 認証状態を保持するコンテキスト
const ClerkMockContext = createContext<{ user: MockClerkUser } | null>(null);

// モック用の Provider
// StorybookのDecoratorからユーザー情報を受け取ります
export const ClerkProvider = ({ children, user }: { children: React.ReactNode; user?: MockClerkUser | null }) => {
  return (
    <ClerkMockContext.Provider value={user ? { user } : null}>
      {children}
    </ClerkMockContext.Provider>
  );
};

// --- 以下、Clerkコンポーネント/フックのモック ---

export const SignedIn = ({ children }: { children: React.ReactNode }) => {
  const context = useContext(ClerkMockContext);
  return context?.user ? <>{children}</> : null;
};

export const SignedOut = ({ children }: { children: React.ReactNode }) => {
  const context = useContext(ClerkMockContext);
  return !context?.user ? <>{children}</> : null;
};

type MockAppearance = { elements?: Record<string, React.CSSProperties> };

// 本物と同じく、トリガーのボタンの中にアバターを出す。appearance のスタイルも反映する
export const UserButton = ({ appearance }: { appearance?: MockAppearance }) => {
  const context = useContext(ClerkMockContext);
  const imageUrl = context?.user?.imageUrl;
  const elements = appearance?.elements ?? {};

  return (
    <button type="button" aria-label="アカウント" className="no-min-size" style={elements.userButtonTrigger}>
      <span
        className="flex items-center justify-center w-7 h-7 rounded-full overflow-hidden bg-gray-700"
        style={elements.userButtonAvatarBox}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Storybook 用のモックのため next/image を使わない。
          <img src={imageUrl} alt="" className="w-full h-full object-cover" style={elements.userButtonAvatarImage} />
        ) : (
          <span className="text-xs font-bold text-white" style={elements.userButtonAvatarImage}>
            U
          </span>
        )}
      </span>
    </button>
  );
};

export const SignInButton = ({ children }: { children: React.ReactNode }) => {
  return <button onClick={() => alert("Sign In Clicked (Storybook Mock)")}>{children}</button>;
};

export const useUser = () => {
  const context = useContext(ClerkMockContext);
  return {
    user: context?.user || null,
    isLoaded: true,
    isSignedIn: !!context?.user,
  };
};

export const useAuth = () => {
  const context = useContext(ClerkMockContext);
  return {
    isLoaded: true,
    isSignedIn: !!context?.user,
    userId: context?.user?.id,
    getToken: () => Promise.resolve('mock-token'),
    signOut: () => Promise.resolve(),
  };
};
