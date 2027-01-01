import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { GASTON_BECK } from "@/data/mechanics";
import { MINA_CRAWFORD } from "@/data/operators";
import Scene from "./Scene";

const meta: Meta<typeof Scene> = {
  title: "Scene/Scene",
  component: Scene,
  parameters: { layout: "fullscreen" },
  args: {
    placeIds: [],
    speaker: MINA_CRAWFORD,
    message: "ここにセリフが入ります。",
    placeInfo: <p>場所の情報</p>,
    aside: <p>補足の情報</p>,
    children: <p>操作</p>,
  },
};

export default meta;
type Story = StoryObj<typeof Scene>;

/** 登録のない場所。共通の背景になる */
export const Default: Story = {};

/** 登録のない戦域。環境（宇宙）の背景になる */
export const Space: Story = { args: { placeIds: ["new_theater", "SPACE"] } };

/** 主役を置いた場面。人物は小さくなり、主役の手前に立つ */
export const Subject: Story = {
  args: {
    placeIds: ["HANGAR"],
    speaker: GASTON_BECK,
    aside: undefined,
    subject: <div className="h-full border-2 border-dashed border-[#00f0ff]" />,
  },
};

/** 一覧を広く使う場面 */
export const Compact: Story = {
  args: { placeIds: ["HANGAR"], speaker: GASTON_BECK, isCompact: true },
};

/** 一覧を広く使う場面の、オペレーターの縮小表示 */
export const OperatorCompact: Story = { args: { isCompact: true } };

const PORTRAIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><path d="M0 400V220h300v180z" fill="#0e7490"/><circle cx="150" cy="120" r="100" fill="#67e8f9"/></svg>`;

/** 定義に絵を足したオペレーター。仮の絵と置き換わる */
export const CustomPortrait: Story = {
  args: {
    speaker: {
      ...MINA_CRAWFORD,
      portrait: { src: `data:image/svg+xml,${encodeURIComponent(PORTRAIT_SVG)}`, width: 300, height: 400 },
    },
  },
};
