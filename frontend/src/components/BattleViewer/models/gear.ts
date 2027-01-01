/* frontend/src/components/BattleViewer/models/gear.ts */

import type { Weapon } from "@/types/battle";
import { JOINT_TONE, WEAPON_TONE } from "./tones";
import type { GearModel } from "./types";

const SHIELD_TONE = 0.85;

/**
 * 武器と盾の形。
 *
 * 武器は握る位置が原点で、銃口や刃先は +X を向く。盾は中心が原点。
 */
export const GEAR = {
    rifle: {
        parts: [
            { shape: "box", size: [0.3, 0.08, 0.05], pos: [0.12, 0.01, 0], tone: WEAPON_TONE },
            { shape: "cylinder", size: [0.035, 0.22, 0.035], pos: [0.37, 0.02, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
            { shape: "box", size: [0.09, 0.05, 0.04], pos: [0.1, 0.07, 0], tone: WEAPON_TONE },
        ],
        muzzle: [0.48, 0.02, 0],
    },
    sniperRifle: {
        parts: [
            { shape: "box", size: [0.36, 0.075, 0.05], pos: [0.06, 0.01, 0], tone: WEAPON_TONE },
            { shape: "box", size: [0.14, 0.1, 0.045], pos: [-0.17, -0.01, 0], taper: 0.8, tone: JOINT_TONE },
            { shape: "cylinder", size: [0.035, 0.52, 0.035], pos: [0.49, 0.02, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
            { shape: "box", size: [0.09, 0.055, 0.055], pos: [0.74, 0.02, 0], tone: JOINT_TONE },
            { shape: "cylinder", size: [0.045, 0.18, 0.045], pos: [0.05, 0.068, 0], rot: [0, 0, 90], tone: JOINT_TONE },
        ],
        muzzle: [0.79, 0.02, 0],
    },
    sprayGun: {
        parts: [
            { shape: "box", size: [0.24, 0.08, 0.045], pos: [0.1, 0.01, 0], tone: WEAPON_TONE },
            { shape: "cylinder", size: [0.03, 0.14, 0.03], pos: [0.28, 0.02, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
            { shape: "box", size: [0.07, 0.03, 0.03], pos: [0.08, 0.06, 0], tone: WEAPON_TONE },
        ],
        muzzle: [0.35, 0.02, 0],
    },
    machineGun: {
        parts: [
            { shape: "box", size: [0.26, 0.06, 0.045], pos: [0.12, 0.01, 0], tone: WEAPON_TONE },
            { shape: "cylinder", size: [0.16, 0.045, 0.16], pos: [0.11, 0.06, 0], tone: JOINT_TONE },
            { shape: "cylinder", size: [0.03, 0.12, 0.03], pos: [0.3, 0.015, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
        ],
        muzzle: [0.36, 0.015, 0],
    },
    // 肩に担ぐ。砲身を、握る手の真上に置く
    bazooka: {
        parts: [
            { shape: "box", size: [0.04, 0.3, 0.04], pos: [0, 0.15, 0], tone: JOINT_TONE },
            { shape: "cylinder", size: [0.1, 0.8, 0.1], pos: [-0.03, 0.33, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
            { shape: "cylinder", size: [0.14, 0.09, 0.14], pos: [0.37, 0.33, 0], rot: [0, 0, 90], tone: JOINT_TONE },
        ],
        muzzle: [0.42, 0.33, 0],
        isShouldered: true,
    },
    saber: {
        parts: [
            { shape: "cylinder", size: [0.045, 0.14, 0.045], pos: [0, 0, 0], rot: [0, 0, 90], tone: JOINT_TONE },
            { shape: "box", size: [0.08, 0.54, 0.03], pos: [0.34, 0, 0], rot: [0, 0, -90], taper: 0.5, isBeam: true },
        ],
        muzzle: [0.6, 0, 0],
        handTiltDeg: 40,
    },
    axe: {
        parts: [
            { shape: "cylinder", size: [0.035, 0.36, 0.035], pos: [0.11, 0, 0], rot: [0, 0, 90], tone: WEAPON_TONE },
            { shape: "box", size: [0.13, 0.19, 0.035], pos: [0.25, -0.08, 0], taper: 0.6 },
        ],
        muzzle: [0.28, 0, 0],
        handTiltDeg: 50,
    },
    rod: {
        parts: [
            { shape: "box", size: [0.14, 0.05, 0.05], pos: [0, 0, 0], tone: JOINT_TONE },
            { shape: "box", size: [0.24, 0.035, 0.035], pos: [0.17, 0.04, 0], rot: [0, 0, 25] },
            { shape: "box", size: [0.22, 0.035, 0.035], pos: [0.37, 0.05, 0], rot: [0, 0, -20] },
            { shape: "box", size: [0.24, 0.035, 0.035], pos: [0.53, -0.08, 0], rot: [0, 0, -65] },
        ],
        muzzle: [0.58, -0.18, 0],
    },
    gmShield: {
        parts: [
            { shape: "box", size: [0.32, 0.42, 0.035], pos: [0, 0, 0], tone: SHIELD_TONE },
            { shape: "box", size: [0.18, 0.13, 0.035], pos: [0, -0.27, 0], taper: 1.78, tone: SHIELD_TONE },
        ],
    },
    gundamShield: {
        parts: [
            { shape: "box", size: [0.28, 0.32, 0.035], pos: [0, 0, 0], tone: SHIELD_TONE },
            { shape: "box", size: [0.198, 0.198, 0.034], pos: [0, -0.16, 0], rot: [0, 0, 45], tone: SHIELD_TONE },
        ],
    },
    goufShield: {
        parts: [{ shape: "cylinder", size: [0.26, 0.04, 0.36], pos: [0, 0, 0], rot: [90, 0, 0], tone: SHIELD_TONE }],
    },
    gelgoogShield: {
        parts: [{ shape: "cylinder", size: [0.5, 0.04, 0.36], pos: [0, 0, 0], rot: [0, 0, 90], tone: SHIELD_TONE }],
    },
    gyanShield: {
        parts: [
            { shape: "cylinder", size: [0.42, 0.035, 0.42], pos: [0, 0, 0], rot: [-90, 0, 0], taper: 0.8, tone: SHIELD_TONE },
            { shape: "cylinder", size: [0.13, 0.05, 0.13], pos: [0, 0, -0.035], rot: [-90, 0, 0], taper: 0.4, tone: JOINT_TONE },
        ],
    },
} satisfies Record<string, GearModel>;

export type GearId = keyof typeof GEAR;

// 武器名 → 形。上から順に探す。
export const WEAPON_NAME_PATTERNS: readonly [RegExp, GearId][] = [
    [/hawk|\baxe|ホーク|アックス/i, "axe"],
    [/\brod\b|whip|ロッド|ウィップ/i, "rod"],
    [/saber|sword|blade|knife|naginata|サーベル|ソード|ブレード|ナイフ|ナギナタ|剣/i, "saber"],
    [/bazooka|cannon|launcher|バズーカ|バズ|キャノン|ランチャー|砲/i, "bazooka"],
    [/spray|pistol|スプレー|ピストル/i, "sprayGun"],
    [/machine ?gun|gatling|マシンガン|ガトリング/i, "machineGun"],
    [/snip(?:er|ing)|スナイパー|狙撃/i, "sniperRifle"],
    [/rifle|ライフル/i, "rifle"],
];

/**
 * 武器の形を返す。武器名で分からなければ、格闘は剣、射撃はライフルにする。
 *
 * 自動生成の NPC は格闘武器にも格闘の印が付いていないため、名前を先に見る。
 */
export function resolveWeaponGear(weapon: Pick<Weapon, "name" | "is_melee" | "weapon_type">): GearId {
    const matched = WEAPON_NAME_PATTERNS.find(([pattern]) => pattern.test(weapon.name));
    if (matched) return matched[1];
    return weapon.is_melee || weapon.weapon_type === "MELEE" ? "saber" : "rifle";
}
