import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { MINA_CRAWFORD } from "@/data/operators";
import Scene from "./Scene";

const meta: Meta<typeof Scene> = {
  title: "Scene/Scene",
  component: Scene,
  parameters: { layout: "fullscreen" },
  args: {
    placeIds: [],
    operator: MINA_CRAWFORD,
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

const PORTRAIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><path d="M0 400V220h300v180z" fill="#0e7490"/><circle cx="150" cy="120" r="100" fill="#67e8f9"/></svg>`;

/** 定義に絵を足したオペレーター。仮の絵と置き換わる */
export const CustomPortrait: Story = {
  args: {
    operator: {
      ...MINA_CRAWFORD,
      portrait: { src: `data:image/svg+xml,${encodeURIComponent(PORTRAIT_SVG)}`, width: 300, height: 400 },
    },
  },
};
