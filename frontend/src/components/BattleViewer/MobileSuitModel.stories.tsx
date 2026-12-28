import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ModelComparison, ModelSizes, ModelTurntable, ModelViews } from "./__stories__/ModelPreviewStage";
import { DEFAULT_MODEL } from "./models/default";
import { DOM_MODEL } from "./models/dom";
import { GELGOOG_MODEL } from "./models/gelgoog";
import { GM_MODEL } from "./models/gm";
import { GOUF_MODEL } from "./models/gouf";
import { GUNDAM_MODEL } from "./models/gundam";
import { ZAKU_II_MODEL } from "./models/zaku_ii";
import { getHpColor } from "./utils";

const MODELS = {
    gm: GM_MODEL,
    zaku_ii: ZAKU_II_MODEL,
    gundam: GUNDAM_MODEL,
    gouf: GOUF_MODEL,
    dom: DOM_MODEL,
    gelgoog: GELGOOG_MODEL,
    default: DEFAULT_MODEL,
};

interface ModelStoryArgs {
    modelId: keyof typeof MODELS;
    /** 残り HP（%） */
    hpPercent: number;
    /** 発光の強さ。通常は 0.3、ターゲット中は 0.7 */
    emissiveIntensity: number;
    view: "turntable" | "views" | "sizes" | "comparison";
    autoRotate: boolean;
    /** 手足を付け根から振る角度（度） */
    swingDeg: number;
}

/** 機体モデルを、形・向き・大きさの 3 つの見方で確かめる。 */
function ModelStory({ modelId, hpPercent, emissiveIntensity, view, autoRotate, swingDeg }: ModelStoryArgs) {
    const color = getHpColor(hpPercent, 100);
    if (view === "comparison") {
        return <ModelComparison models={MODELS} color={color} emissiveIntensity={emissiveIntensity} />;
    }
    const preview = { model: MODELS[modelId], color, emissiveIntensity };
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

/** 戦闘中の大きさで 8 方向を並べる */
export const BattleSizes: Story = { args: { view: "sizes" } };

/** 全機種を 44px と 28px で並べ、見分けられるかを確かめる */
export const Comparison: Story = { args: { view: "comparison" }, argTypes: { modelId: { table: { disable: true } } } };
