/* frontend/src/components/BattleViewer/models/index.ts */

import { DEFAULT_MODEL } from "./default";
import { DOM_MODEL } from "./dom";
import { GELGOOG_MODEL } from "./gelgoog";
import { GM_MODEL } from "./gm";
import { GOUF_MODEL } from "./gouf";
import { GUNDAM_MODEL } from "./gundam";
import type { MobileSuitModel } from "./types";
import { ZAKU_II_MODEL } from "./zaku_ii";

/** 機体マスターの ID → モデル。練習機は元の機体の形を使う。 */
const MODELS_BY_MASTER_ID: Record<string, MobileSuitModel> = {
    gundam: GUNDAM_MODEL,
    gm: GM_MODEL,
    gm_trainer: GM_MODEL,
    zaku_ii: ZAKU_II_MODEL,
    zaku_ii_trainer: ZAKU_II_MODEL,
    gouf: GOUF_MODEL,
    dom: DOM_MODEL,
    gelgoog: GELGOOG_MODEL,
};

/** 機体名 → 機体マスターの ID。ID の無い、自動生成の NPC と古いバトルの機体に使う。 */
const MASTER_ID_BY_NAME: Record<string, string> = {
    "Gundam": "gundam",
    "ガンダム": "gundam",
    "RGM-79 GM": "gm",
    "RGM-79T GM Trainer": "gm_trainer",
    "Zaku II": "zaku_ii",
    "ザクII": "zaku_ii",
    "MS-06T Zaku II Trainer": "zaku_ii_trainer",
    "Gouf": "gouf",
    "グフ": "gouf",
    "Dom": "dom",
    "ドム": "dom",
    // ドムの宇宙用で、外見がほぼ同じ
    "Rick Dom": "dom",
    "リック・ドム": "dom",
    "Gelgoog": "gelgoog",
    "ゲルググ": "gelgoog",
};
const NPC_SUFFIX = / \(NPC\)$/;

const warnedMasterIds = new Set<string>();

/** モデルの登録漏れに気付けるよう、開発中だけ 1 機種につき 1 回知らせる。 */
function warnMissingModel(masterId: string) {
    if (process.env.NODE_ENV !== "development" || warnedMasterIds.has(masterId)) return;
    warnedMasterIds.add(masterId);
    console.warn(`機体モデルが未登録のため、既定の形で表示します: ${masterId}`);
}

/** 機体のモデルを返す。機体マスターの ID、機体名の順に探し、無ければ既定の形にする。 */
export function resolveMobileSuitModel(unit: {
    name: string;
    master_mobile_suit_id?: string | null;
}): MobileSuitModel {
    const masterId = unit.master_mobile_suit_id;
    if (masterId && Object.hasOwn(MODELS_BY_MASTER_ID, masterId)) return MODELS_BY_MASTER_ID[masterId];
    if (masterId) {
        warnMissingModel(masterId);
        return DEFAULT_MODEL;
    }
    const baseName = unit.name.replace(NPC_SUFFIX, "");
    return Object.hasOwn(MASTER_ID_BY_NAME, baseName)
        ? MODELS_BY_MASTER_ID[MASTER_ID_BY_NAME[baseName]]
        : DEFAULT_MODEL;
}
