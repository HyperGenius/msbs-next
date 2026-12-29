// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Unicode で絵文字とされる文字。数字や © なども含まれるため除く
const EMOJI = "/(?![0-9#*©®™])\\p{Emoji}/u";
const NO_EMOJI_MESSAGE =
  "絵文字は環境ごとに見た目が変わるため使わない。components/icons/TablerIcons.tsx のアイコンを使う（frontend/CLAUDE.md「アイコンの扱い」）";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  ...storybook.configs["flat/recommended"],
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...[`Literal[value=${EMOJI}]`, `JSXText[value=${EMOJI}]`, `TemplateElement[value.raw=${EMOJI}]`].map(
          (selector) => ({ selector, message: NO_EMOJI_MESSAGE }),
        ),
      ],
    },
  },
]);

export default eslintConfig;
