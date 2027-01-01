import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";
import type { Weapon } from "@/types/battle";
import { MobileSuitSilhouette, WeaponSilhouette } from "./Silhouette";
import { SUIT_ART } from "./suitArt";

const weapon = (name: string): Weapon => ({ id: name, name, power: 100, range: 400, accuracy: 70 });

const UNIT_IDS = [...Object.keys(SUIT_ART), "unknown"];
const WEAPON_NAMES = [
  "Beam Rifle",
  "Beam Spray Gun",
  "Zaku Machine Gun",
  "Giant Bazooka",
  "Beam Saber",
  "Heat Hawk",
  "Heat Rod",
  "Unknown Weapon",
];

/** 全機種と全部の武器の形を並べる。形の用意が無いものは、既定の形になる。 */
function SilhouetteCatalog() {
  return (
    <div className="space-y-6 bg-[#0a0a0a] p-4 font-mono text-xs text-[#00ff41]">
      <div className="flex flex-wrap gap-4">
        {UNIT_IDS.map((id) => (
          <div key={id}>
            <MobileSuitSilhouette
              name={id}
              masterMobileSuitId={id}
              weapons={["Beam Rifle", "Beam Saber", "Hyper Bazooka"].map(weapon)}
              className="h-36 w-36"
            />
            {id}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        {WEAPON_NAMES.map((name) => (
          <div key={name}>
            <WeaponSilhouette weapon={weapon(name)} className="h-16 w-36" />
            {name}
          </div>
        ))}
      </div>
    </div>
  );
}

const meta = {
  title: "Silhouette",
  component: SilhouetteCatalog,
} satisfies Meta<typeof SilhouetteCatalog>;

export default meta;

export const Catalog: StoryObj<typeof meta> = {
  play: async ({ canvas }) => {
    await waitFor(
      () => expect(canvas.getAllByRole("img")).toHaveLength(UNIT_IDS.length + WEAPON_NAMES.length),
      { timeout: 20_000 },
    );
    const sources = canvas.getAllByRole("img").map((img) => img.getAttribute("src"));
    // 機体は全部違う形になる。空の絵を使い回していれば、ここで気づける
    await expect(new Set(sources.slice(0, UNIT_IDS.length)).size).toBe(UNIT_IDS.length);
  },
};
