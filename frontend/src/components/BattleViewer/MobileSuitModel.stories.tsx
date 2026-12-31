import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { WEAPONS, type WeaponKey } from "./__stories__/battleLogFixtures";
import { ModelComparison, ModelLoadouts, ModelSizes, ModelTurntable, ModelViews } from "./__stories__/ModelPreviewStage";
import { ACGUY_MODEL } from "./models/acguy";
import { DEFAULT_MODEL } from "./models/default";
import { DOM_MODEL } from "./models/dom";
import { GELGOOG_MODEL } from "./models/gelgoog";
import { GM_MODEL } from "./models/gm";
import { GM_SNIPER_CUSTOM_MODEL } from "./models/gm_sniper_custom";
import { GOUF_MODEL } from "./models/gouf";
import { GUNDAM_MODEL } from "./models/gundam";
import { GYAN_MODEL } from "./models/gyan";
import { buildLoadout } from "./models/loadout";
import { computePose } from "./models/pose";
import { Z_GOK_MODEL } from "./models/z_gok";
import { ZAKU_II_MODEL } from "./models/zaku_ii";
import { getHpColor } from "./utils";

const MODELS = {
    gm: GM_MODEL,
    gm_sniper_custom: GM_SNIPER_CUSTOM_MODEL,
    zaku_ii: ZAKU_II_MODEL,
    gundam: GUNDAM_MODEL,
    gouf: GOUF_MODEL,
    dom: DOM_MODEL,
    gelgoog: GELGOOG_MODEL,
    acguy: ACGUY_MODEL,
    z_gok: Z_GOK_MODEL,
    gyan: GYAN_MODEL,
    default: DEFAULT_MODEL,
};

type ModelId = keyof typeof MODELS;

/** 機体マスターが初めから持つ武器。 */
const STANDARD_WEAPONS: Record<ModelId, WeaponKey[]> = {
    gm: ["SPRAY_GUN"],
    gm_sniper_custom: ["SNIPER_RIFLE", "SPRAY_GUN"],
    zaku_ii: ["MACHINE_GUN"],
    gundam: ["BEAM_RIFLE"],
    gouf: ["HEAT_ROD"],
    dom: ["GIANT_BAZOOKA"],
    gelgoog: ["BEAM_RIFLE"],
    acguy: ["MACHINE_GUN"],
    z_gok: ["SPRAY_GUN"],
    gyan: ["BEAM_SABER"],
    default: ["MACHINE_GUN"],
};

const LOADOUTS: Record<string, WeaponKey[]> = {
    "ライフル＋サーベル": ["BEAM_RIFLE", "BEAM_SABER"],
    "スプレーガン": ["SPRAY_GUN"],
    "マシンガン＋ホーク": ["MACHINE_GUN", "HEAT_HAWK"],
    "ホーク＋マシンガン": ["HEAT_HAWK", "MACHINE_GUN"],
    "サーベル＋バズーカ": ["BEAM_SABER", "GIANT_BAZOOKA"],
    "ロッド": ["HEAT_ROD"],
    "両手持ちの狙撃銃＋スプレーガン": ["SNIPER_RIFLE", "SPRAY_GUN"],
    "背中にバズーカとライフル": ["MACHINE_GUN", "HEAT_HAWK", "GIANT_BAZOOKA", "BEAM_RIFLE"],
};

/** 機体と、持たせた武器の組を返す。 */
function equip(modelId: ModelId, weapons: WeaponKey[]) {
    const model = MODELS[modelId];
    return { model, gear: buildLoadout(model, { weapons: weapons.map((key) => WEAPONS[key]) }) };
}

interface ModelStoryArgs {
    modelId: ModelId;
    /** 機体マスターが初めから持つ武器を持たせる */
    isArmed: boolean;
    /** 残り HP（%） */
    hpPercent: number;
    /** 発光の強さ。通常は 0.3、ターゲット中は 0.7 */
    emissiveIntensity: number;
    view: "turntable" | "views" | "twoHanded" | "sizes" | "comparison" | "loadouts";
    autoRotate: boolean;
    /** 手足を付け根から振る角度（度） */
    swingDeg: number;
}

const STANDING = { gait: "idle", forward: 0, side: 0, phase: 0, holdsWithBothHands: true } as const;

/** 両手持ちの銃を抱えた姿勢と、撃つ瞬間の姿勢を上下に並べる。 */
function TwoHandedPoses(preview: Omit<Parameters<typeof ModelViews>[0], "swingDeg" | "pose">) {
    return (
        <>
            <ModelViews {...preview} pose={computePose({ ...STANDING, actions: [] })} />
            <ModelViews
                {...preview}
                pose={computePose({ ...STANDING, actions: [{ kind: "shoot", elapsed: 0, arm: "RIGHT_ARM" }] })}
            />
        </>
    );
}

/** 機体モデルを、形・向き・大きさの 3 つの見方で確かめる。 */
function ModelStory({ modelId, isArmed, hpPercent, emissiveIntensity, view, autoRotate, swingDeg }: ModelStoryArgs) {
    const color = getHpColor(hpPercent, 100);
    const look = { color, emissiveIntensity };
    const equipStandard = (id: ModelId) => equip(id, isArmed ? STANDARD_WEAPONS[id] : []);
    if (view === "comparison") {
        const models = Object.fromEntries((Object.keys(MODELS) as ModelId[]).map((id) => [id, equipStandard(id)]));
        return <ModelComparison models={models} {...look} />;
    }
    if (view === "loadouts") {
        const loadouts = Object.fromEntries(
            Object.entries(LOADOUTS).map(([label, weapons]) => [label, equip(modelId, weapons)]),
        );
        return <ModelLoadouts loadouts={loadouts} {...look} />;
    }
    const preview = { ...equipStandard(modelId), ...look };
    if (view === "twoHanded") return <TwoHandedPoses {...preview} />;
    if (view === "views") return <ModelViews {...preview} swingDeg={swingDeg} />;
    if (view === "sizes") return <ModelSizes {...preview} />;
    return <ModelTurntable {...preview} autoRotate={autoRotate} />;
}

const meta: Meta<ModelStoryArgs> = {
    title: "BattleViewer/MobileSuitModel",
    component: ModelStory,
    // Canvas を並べると WebGL コンテキスト数の上限を超えるため、Docs ページを作らない
    tags: ["!autodocs"],
    parameters: {
        layout: "fullscreen",
        backgrounds: { default: "dark" },
    },
    decorators: [
        (Story) => (
            <div className="min-h-screen bg-black">
                <Story />
            </div>
        ),
    ],
    args: {
        modelId: "gm",
        isArmed: true,
        hpPercent: 100,
        emissiveIntensity: 0.3,
        view: "turntable",
        autoRotate: false,
        swingDeg: 0,
    },
    argTypes: {
        modelId: { control: "select", options: Object.keys(MODELS) },
        hpPercent: { control: { type: "range", min: 0, max: 100, step: 5 } },
        emissiveIntensity: { control: { type: "range", min: 0, max: 3, step: 0.1 } },
        view: { table: { disable: true } },
        autoRotate: { if: { arg: "view", eq: "turntable" } },
        swingDeg: { control: { type: "range", min: -90, max: 90, step: 5 }, if: { arg: "view", eq: "views" } },
    },
};

export default meta;
type Story = StoryObj<ModelStoryArgs>;

/** ドラッグで回して形を見る */
export const Turntable: Story = {};

/** 正面・右側面・背面・斜め上を並べる */
export const FourViews: Story = { args: { view: "views" } };

/** 手足を付け根から振り、軸の位置がずれていないかを確かめる */
export const Joints: Story = { args: { view: "views", swingDeg: 35 } };

/** 両手持ちの銃に、左手が添っているかを確かめる */
export const TwoHanded: Story = { args: { view: "twoHanded", modelId: "gm_sniper_custom" } };

/** 戦闘中の大きさで 8 方向を並べる */
export const BattleSizes: Story = { args: { view: "sizes" } };

/** 武器の組み合わせを変えて、持ち方と形を確かめる */
export const Loadouts: Story = { args: { view: "loadouts" } };

/** 全機種を 35px と 22px で並べ、見分けられるかを確かめる */
export const Comparison: Story = { args: { view: "comparison" }, argTypes: { modelId: { table: { disable: true } } } };

/** 武器を外しても、機体だけで見分けられるかを確かめる */
export const ComparisonUnarmed: Story = { ...Comparison, args: { view: "comparison", isArmed: false } };
