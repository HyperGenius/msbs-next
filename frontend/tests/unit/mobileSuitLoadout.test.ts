import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getModelGeometry } from "@/components/BattleViewer/models/buildGeometry";
import { DEFAULT_MODEL } from "@/components/BattleViewer/models/default";
import { DOM_MODEL } from "@/components/BattleViewer/models/dom";
import { resolveWeaponGear } from "@/components/BattleViewer/models/gear";
import { GELGOOG_MODEL } from "@/components/BattleViewer/models/gelgoog";
import { GM_MODEL } from "@/components/BattleViewer/models/gm";
import { buildLoadout, getMuzzleOffset } from "@/components/BattleViewer/models/loadout";
import type { Weapon } from "@/types/battle";

function weapon(name: string, overrides: Partial<Weapon> = {}): Weapon {
    return { id: name, name, power: 100, range: 300, accuracy: 70, ...overrides };
}

const RIFLE = weapon("Beam Rifle");
const SABER = weapon("Beam Saber", { is_melee: true });
const MACHINE_GUN = weapon("Zaku Machine Gun");
const BAZOOKA = weapon("Giant Bazooka");

describe("resolveWeaponGear", () => {
    it.each([
        ["Beam Rifle (Gelgoog)", "rifle"],
        ["ビームライフル", "rifle"],
        ["スナイパーライフル", "sniperRifle"],
        ["Sniper Rifle", "sniperRifle"],
        ["Beam Spray Gun(Trainer)", "sprayGun"],
        ["High Mobility Zaku Machine Gun", "machineGun"],
        ["ザクマシンガン改", "machineGun"],
        ["Hyper Bazooka", "bazooka"],
        ["ビームサーベル", "saber"],
        ["Heat Rod", "rod"],
        // 自動生成の NPC のヒートホークには、格闘の印が付いていない
        ["Heat Hawk", "axe"],
    ])("%s は %s の形にする", (name, expected) => {
        expect(resolveWeaponGear(weapon(name))).toBe(expected);
    });

    it("名前で分からない武器は、格闘なら剣、射撃ならライフルにする", () => {
        expect(resolveWeaponGear(weapon("Sea Serpent"))).toBe("rifle");
        expect(resolveWeaponGear(weapon("???", { is_melee: true }))).toBe("saber");
        expect(resolveWeaponGear(weapon("???", { weapon_type: "MELEE" }))).toBe("saber");
    });
});

describe("buildLoadout", () => {
    const describeGear = (gear: ReturnType<typeof buildLoadout>) => gear.map(({ gearId, part }) => [gearId, part]);

    it("スロットの順に、右腕・左腕・背中へ付ける", () => {
        const gear = buildLoadout(DEFAULT_MODEL, { weapons: [RIFLE, SABER, BAZOOKA, MACHINE_GUN] });
        expect(describeGear(gear)).toEqual([
            ["rifle", "RIGHT_ARM"],
            ["saber", "LEFT_ARM"],
            ["bazooka", "TORSO"],
            ["machineGun", "TORSO"],
        ]);
    });

    it("左手の武器と標準の盾を、同時に持てる", () => {
        expect(describeGear(buildLoadout(GM_MODEL, { weapons: [RIFLE, SABER] }))).toEqual([
            ["rifle", "RIGHT_ARM"],
            ["saber", "LEFT_ARM"],
            ["gmShield", "LEFT_ARM"],
        ]);
    });

    it("失っている腕の武器と盾は付けない", () => {
        const weapons = [RIFLE, SABER];
        expect(describeGear(buildLoadout(GM_MODEL, { weapons, missing_parts: ["LEFT_ARM"] }))).toEqual([
            ["rifle", "RIGHT_ARM"],
        ]);
        expect(describeGear(buildLoadout(GELGOOG_MODEL, { weapons, missing_parts: ["RIGHT_ARM", "LEFT_ARM"] }))).toEqual([
            ["gelgoogShield", "TORSO"],
        ]);
    });

    it("右腕が両手持ちなら、2 番目から背中へ付ける", () => {
        const sniper = weapon("スナイパーライフル", { is_two_handed: true });
        const gear = buildLoadout(DEFAULT_MODEL, { weapons: [sniper, RIFLE, MACHINE_GUN, BAZOOKA] });
        expect(describeGear(gear)).toEqual([
            ["sniperRifle", "RIGHT_ARM"],
            ["rifle", "TORSO"],
            ["machineGun", "TORSO"],
        ]);
    });

    it("武器の情報が無い機体も扱える", () => {
        expect(buildLoadout(DEFAULT_MODEL, {})).toEqual([]);
    });
});

describe("getModelGeometry の装備", () => {
    const count = (geometry: THREE.BufferGeometry) => geometry.getAttribute("position").count;

    it("装備を結合し、同じ装備なら同じジオメトリを使い回す", () => {
        const geometry = getModelGeometry(GM_MODEL, buildLoadout(GM_MODEL, { weapons: [RIFLE] }));
        expect(count(geometry)).toBeGreaterThan(count(getModelGeometry(GM_MODEL)));
        expect(getModelGeometry(GM_MODEL, buildLoadout(GM_MODEL, { weapons: [weapon("Other Rifle")] }))).toBe(geometry);
        expect(getModelGeometry(GM_MODEL, buildLoadout(GM_MODEL, { weapons: [BAZOOKA] }))).not.toBe(geometry);
        // 左右が違えば別の形になる
        expect(getModelGeometry(GM_MODEL, buildLoadout(GM_MODEL, { weapons: [SABER, RIFLE] }))).not.toBe(
            getModelGeometry(GM_MODEL, buildLoadout(GM_MODEL, { weapons: [RIFLE, SABER] })),
        );
    });
});

describe("getMuzzleOffset", () => {
    const unit = { weapons: [BAZOOKA, MACHINE_GUN, RIFLE] };

    it("正面へ構えた銃口が、機体の前にある", () => {
        const muzzle = getMuzzleOffset(DOM_MODEL, unit, { id: BAZOOKA.id })!;
        expect(muzzle.x).toBeGreaterThan(0.4);
        expect(muzzle.y).toBeCloseTo(0.88);
        expect(muzzle.z).toBeCloseTo(0.25);
    });

    it("機体の向きに合わせて回る", () => {
        const front = getMuzzleOffset(DOM_MODEL, unit, { id: BAZOOKA.id })!;
        // heading 90 度は +Z を向く。右手は -X 側に来る
        const turned = getMuzzleOffset(DOM_MODEL, unit, { id: BAZOOKA.id }, 90)!;
        expect(turned.z).toBeCloseTo(front.x);
        expect(turned.x).toBeCloseTo(-front.z);
        expect(turned.y).toBeCloseTo(front.y);
    });

    it("ID で見つからなければ、武器名で探す", () => {
        expect(getMuzzleOffset(DOM_MODEL, unit, { name: MACHINE_GUN.name })!.z).toBeLessThan(0);
    });

    it("背中の武器と、持っていない武器では返さない", () => {
        expect(getMuzzleOffset(DOM_MODEL, unit, { id: RIFLE.id })).toBeUndefined();
        expect(getMuzzleOffset(DOM_MODEL, unit, { id: "unknown", name: "unknown" })).toBeUndefined();
        expect(getMuzzleOffset(DOM_MODEL, {}, {})).toBeUndefined();
    });
});
