/* frontend/src/components/BattleViewer/models/index.ts */

import { ACGUY_MODEL } from "./acguy";
import { DEFAULT_MODEL } from "./default";
import { DOM_MODEL } from "./dom";
import { GELGOOG_MODEL } from "./gelgoog";
import { GM_MODEL } from "./gm";
import { GM_SNIPER_CUSTOM_MODEL } from "./gm_sniper_custom";
import { GOUF_MODEL } from "./gouf";
import { GUNDAM_MODEL } from "./gundam";
import { GYAN_MODEL } from "./gyan";
import type { MobileSuitModel } from "./types";
import { Z_GOK_MODEL } from "./z_gok";
import { ZAKU_II_MODEL } from "./zaku_ii";

/** 機体マスターの ID → モデル。練習機は元の機体の形を、外見がほぼ同じリック・ドムはドムの形を使う。 */
export const MODELS_BY_MASTER_ID: Record<string, MobileSuitModel> = {
    gundam: GUNDAM_MODEL,
    gm: GM_MODEL,
    gm_trainer: GM_MODEL,
    gm_sniper_custom: GM_SNIPER_CUSTOM_MODEL,
    zaku_ii: ZAKU_II_MODEL,
    zaku_ii_trainer: ZAKU_II_MODEL,
    gouf: GOUF_MODEL,
    dom: DOM_MODEL,
    gelgoog: GELGOOG_MODEL,
    rick_dom: DOM_MODEL,
    acguy: ACGUY_MODEL,
    z_gok: Z_GOK_MODEL,
    gyan: GYAN_MODEL,
};

/** 機体名 → 機体マスターの ID。ID の無い、自動生成の NPC と古いバトルの機体に使う。 */
const MASTER_ID_BY_NAME: Record<string, string> = {
    "Gundam": "gundam",
    "ガンダム": "gundam",
    "RGM-79 GM": "gm",
    "RGM-79T GM Trainer": "gm_trainer",
    "GM Sniper Custom": "gm_sniper_custom",
    "ジムスナイパーカスタム": "gm_sniper_custom",
    "Zaku II": "zaku_ii",
    "ザクII": "zaku_ii",
    "MS-06T Zaku II Trainer": "zaku_ii_trainer",
    "Gouf": "gouf",
    "グフ": "gouf",
    "Dom": "dom",
    "ドム": "dom",
    "Rick Dom": "rick_dom",
    "リック・ドム": "rick_dom",
    "Gelgoog": "gelgoog",
    "ゲルググ": "gelgoog",
    "Acguy": "acguy",
    "アッガイ": "acguy",
    "Z'Gok": "z_gok",
    "ズゴック": "z_gok",
    "Gyan": "gyan",
    "ギャン": "gyan",
};
const NPC_SUFFIX = / \(NPC\)$/;

const warnedMasterIds = new Set<string>();

/** モデルの登録漏れに気付けるよう、開発中だけ 1 機種につき 1 回知らせる。 */
function warnMissingModel(masterId: string) {
    if (process.env.NODE_ENV !== "development" || warnedMasterIds.has(masterId)) return;
    warnedMasterIds.add(masterId);
    console.warn(`機体モデルが未登録のため、既定の形で表示します: ${masterId}`);
}

interface UnitIdentity {
    name: string;
    master_mobile_suit_id?: string | null;
}

/** 機体マスターの ID を返す。ID の無い機体は機体名から探し、分からなければ undefined を返す。 */
export function resolveMasterId({ name, master_mobile_suit_id }: UnitIdentity): string | undefined {
    if (master_mobile_suit_id) return master_mobile_suit_id;
    const baseName = name.replace(NPC_SUFFIX, "");
    return Object.hasOwn(MASTER_ID_BY_NAME, baseName) ? MASTER_ID_BY_NAME[baseName] : undefined;
}

/** 機体のモデルを返す。機体マスターの ID、機体名の順に探し、無ければ既定の形にする。 */
export function resolveMobileSuitModel(unit: UnitIdentity): MobileSuitModel {
    const masterId = resolveMasterId(unit);
    if (!masterId) return DEFAULT_MODEL;
    if (Object.hasOwn(MODELS_BY_MASTER_ID, masterId)) return MODELS_BY_MASTER_ID[masterId];
    warnMissingModel(masterId);
    return DEFAULT_MODEL;
}
