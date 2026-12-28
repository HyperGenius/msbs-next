import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  reactCompiler: true,
  async redirects() {
    return [
      // ハイフンなし /signup を正式な /sign-up にリダイレクト
      {
        source: "/signup",
        destination: "/sign-up",
        permanent: false,
      },
      {
        source: "/signup/:path*",
        destination: "/sign-up/:path*",
        permanent: false,
      },
    ];
  },
};

/** 画面の撮影（npm run shots）で、Clerk をモックに差し替える設定。 */
const uiShotsConfig: NextConfig = {
  ...nextConfig,
  turbopack: {
    resolveAlias: {
      "@clerk/nextjs": "./tools/ui-shots/clerk/client.tsx",
      "@clerk/nextjs/server": "./tools/ui-shots/clerk/server.ts",
    },
  },
};

export default function config(phase: string): NextConfig {
  // モックは認証を素通りさせる。本番のビルドに混ざらないよう、next dev のときだけ差し替える。
  const isUiShots = phase === PHASE_DEVELOPMENT_SERVER && process.env.UI_SHOTS === "1";
  return isUiShots ? uiShotsConfig : nextConfig;
}
