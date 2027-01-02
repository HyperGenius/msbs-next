import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";
import { MobileSuitSilhouette } from "@/components/silhouette/Silhouette";
import { SUIT_ART } from "@/components/silhouette/suitArt";
import { GASTON_BECK } from "@/data/mechanics";
import type { Weapon } from "@/types/battle";
import Scene from "./Scene";

const WEAPONS: Weapon[] = ["Beam Rifle", "Beam Saber", "Hyper Bazooka"].map((name) => ({
  id: name,
  name,
  power: 100,
  range: 400,
  accuracy: 70,
}));

/** 格納庫・整備長・機体を、ガレージと同じ位置に並べる。差し替えた絵のなじみ方を見る */
function GarageScene({ masterId }: { masterId: string }) {
  return (
    // Scene は親の高さに合わせて広がる
    <div className="h-screen">
      <Scene
        placeIds={["HANGAR"]}
        speaker={GASTON_BECK}
        message="整備は万全だ。いつでも出せるぞ。"
        placeInfo={<p className="text-[21px] md:text-3xl font-bold text-[#00f0ff]">{masterId}</p>}
        subject={
          <MobileSuitSilhouette
            name={masterId}
            masterMobileSuitId={masterId}
            weapons={WEAPONS}
            isLarge
            className="h-full"
          />
        }
      >
        {/* 実際の画面で、機体の一覧とボタンが占める高さ */}
        <div className="h-[156px]" />
      </Scene>
    </div>
  );
}

const meta = {
  title: "Scene/Garage",
  component: GarageScene,
  parameters: { layout: "fullscreen" },
  args: { masterId: "gundam" },
  argTypes: { masterId: { control: "select", options: Object.keys(SUIT_ART) } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByAltText(/のシルエット$/)).toBeVisible(), { timeout: 20_000 });
  },
} satisfies Meta<typeof GarageScene>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pc: Story = {};

/** スマートフォンの幅。背景がスマートフォン用の画像に替わる */
export const Phone: Story = { globals: { viewport: { value: "mobile2", isRotated: false } } };
