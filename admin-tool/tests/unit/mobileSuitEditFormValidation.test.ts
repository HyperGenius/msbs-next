/* frontend/tests/unit/mobileSuitEditFormValidation.test.ts */
import { describe, it, expect } from "vitest";
import { masterMobileSuitSchema, mergeMobileSuitSpecs, weaponSchema } from "@/components/admin/MobileSuitEditForm";

// ============================================================
// テストデータ
// ============================================================

const validWeapon = {
  id: "beam_rifle",
  name: "Beam Rifle",
  power: 150,
  range: 500,
  accuracy: 75,
  type: "BEAM" as const,
  optimal_range: 320,
  decay_rate: 0.09,
  is_melee: false,
  is_two_handed: false,
  en_cost: 10,
  cool_down_turn: 0,
};

const validMobileSuit = {
  id: "rx_78_2",
  name: "RX-78-2 Gundam",
  name_ja: "ガンダム",
  model_number: "RX-78-2",
  price: 1500,
  faction: "FEDERATION",
  description: "宇宙世紀を代表するモビルスーツ。",
  weapon_slot_count: 2,
  beam_generator_lv: 1,
  is_trainer: false,
  starter_faction: "" as const,
  specs: {
    max_hp: 1000,
    armor: 80,
    mobility: 1.2,
    sensor_range: 600,
    beam_resistance: 0.1,
    physical_resistance: 0.2,
    max_en: 1000,
    en_recovery: 100,
    melee_aptitude: 1.2,
    shooting_aptitude: 1.3,
    accuracy_bonus: 5.0,
    evasion_bonus: 0.0,
    acceleration_bonus: 1.0,
    turning_bonus: 1.0,
    max_speed: 95,
    weapons: [validWeapon],
    terrain_adaptability: { SPACE: "A", FOREST: "B" },
  },
  blueprint: { is_standard_issue: true, duplicate_credit_value: 100, tech_requirements: [] },
};

// ============================================================
// weaponSchema テスト
// ============================================================

describe("weaponSchema", () => {
  it("有効な武器データを受け入れる", () => {
    const result = weaponSchema.safeParse(validWeapon);
    expect(result.success).toBe(true);
  });

  it("id が空の場合はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, id: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("id");
  });

  it("id がスネークケース以外の場合はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, id: "Beam-Rifle" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("id");
  });

  it("name が空の場合はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, name: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("name");
  });

  it("power が 0 以下の場合はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, power: 0 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("power");
  });

  it("accuracy が 100 超の場合はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, accuracy: 101 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("accuracy");
  });

  it("type が BEAM/PHYSICAL 以外はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, type: "LASER" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("type");
  });

  it("is_melee が boolean 以外はエラー", () => {
    const result = weaponSchema.safeParse({ ...validWeapon, is_melee: "yes" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toContain("is_melee");
  });
});

// ============================================================
// masterMobileSuitSchema テスト
// ============================================================

describe("masterMobileSuitSchema", () => {
  it("有効な機体データを受け入れる", () => {
    const result = masterMobileSuitSchema.safeParse(validMobileSuit);
    expect(result.success).toBe(true);
  });

  it("id が空の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, id: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("id"))).toBe(true);
  });

  it("id がスネークケース以外の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, id: "RX-78-2" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("id"))).toBe(true);
  });

  it("id にスペースが含まれる場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, id: "rx 78 2" });
    expect(result.success).toBe(false);
  });

  it("name が空の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, name: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("name"))).toBe(true);
  });

  it("price が負の値の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, price: -100 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("price"))).toBe(true);
  });

  it("price が 0 は許可される", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, price: 0 });
    expect(result.success).toBe(true);
  });

  it("specs.max_hp が 0 以下の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, max_hp: 0 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("max_hp"))).toBe(true);
  });

  it("specs.mobility が 0 の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, mobility: 0 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("mobility"))).toBe(true);
  });

  it("specs.beam_resistance が 1 超の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, beam_resistance: 1.5 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("beam_resistance"))).toBe(true);
  });

  it("specs.max_speed は送信値に残り、0 以下はエラー", () => {
    const parsed = masterMobileSuitSchema.safeParse(validMobileSuit);
    expect(parsed.success && parsed.data.specs.max_speed).toBe(95);
    const invalid = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, max_speed: 0 },
    });
    expect(invalid.success).toBe(false);
  });

  it("specs.en_recovery が負の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, en_recovery: -1 },
    });
    expect(result.success).toBe(false);
  });

  it("specs.max_en が整数でない場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, max_en: 1000.5 },
    });
    expect(result.success).toBe(false);
  });

  it("specs.weapons が空配列の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, weapons: [] },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("weapons"))).toBe(true);
  });

  it("specs.weapons が複数のとき全て有効ならOK", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: {
        ...validMobileSuit.specs,
        weapons: [
          validWeapon,
          {
            ...validWeapon,
            id: "beam_saber",
            name: "Beam Saber",
            type: "PHYSICAL",
            is_melee: true,
          },
        ],
      },
    });
    expect(result.success).toBe(true);
  });

  it("specs.weapons の中に無効な武器があればエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: {
        ...validMobileSuit.specs,
        weapons: [
          validWeapon,
          { ...validWeapon, id: "InvalidWeapon-ID" }, // スネークケースでない
        ],
      },
    });
    expect(result.success).toBe(false);
  });

  it("faction が空文字は許可される", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, faction: "" });
    expect(result.success).toBe(true);
  });

  it("description が空文字は許可される", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, description: "" });
    expect(result.success).toBe(true);
  });

  it("accuracy_bonus が負値でも許可される", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      specs: { ...validMobileSuit.specs, accuracy_bonus: -5.0 },
    });
    expect(result.success).toBe(true);
  });

  it("weapon_slot_count が 0 以下の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, weapon_slot_count: 0 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("weapon_slot_count"))).toBe(true);
  });

  it("beam_generator_lv が負の値の場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, beam_generator_lv: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("beam_generator_lv"))).toBe(true);
  });

  it("beam_generator_lv が 0 は許可される", () => {
    const result = masterMobileSuitSchema.safeParse({ ...validMobileSuit, beam_generator_lv: 0 });
    expect(result.success).toBe(true);
  });

  it("武器数が weapon_slot_count を超える場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      weapon_slot_count: 1,
      specs: {
        ...validMobileSuit.specs,
        weapons: [
          validWeapon,
          { ...validWeapon, id: "beam_saber", name: "Beam Saber", type: "PHYSICAL", is_melee: true },
        ],
      },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("weapon_slot_count"))).toBe(true);
  });

  it("BEAM武器の要求Lvがbeam_generator_lvを超える場合はエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      beam_generator_lv: 0,
      specs: {
        ...validMobileSuit.specs,
        weapons: [{ ...validWeapon, required_beam_generator_lv: 2 }],
      },
    });
    expect(result.success).toBe(false);
    expect(
      result.error?.issues.some((i) => i.path.includes("required_beam_generator_lv"))
    ).toBe(true);
  });

  it("PHYSICAL武器はrequired_beam_generator_lvがbeam_generator_lvを超えても許可される", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      beam_generator_lv: 0,
      specs: {
        ...validMobileSuit.specs,
        weapons: [{ ...validWeapon, type: "PHYSICAL", required_beam_generator_lv: 5 }],
      },
    });
    expect(result.success).toBe(true);
  });

  it("練習機は配る勢力を設定できる", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      is_trainer: true,
      starter_faction: "FEDERATION",
    });
    expect(result.success).toBe(true);
  });

  it("練習機ではない機体に配る勢力を設定するとエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      starter_faction: "ZEON",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path.includes("starter_faction"))).toBe(true);
  });

  it("配る勢力に不正な値を指定するとエラー", () => {
    const result = masterMobileSuitSchema.safeParse({
      ...validMobileSuit,
      is_trainer: true,
      starter_faction: "NEUTRAL",
    });
    expect(result.success).toBe(false);
  });
});

describe("両手持ちの武器", () => {
  const rifle = { ...validWeapon, id: "sniper_rifle", is_two_handed: true };
  const parse = (weapons: (typeof validWeapon)[]) =>
    masterMobileSuitSchema.safeParse({ ...validMobileSuit, specs: { ...validMobileSuit.specs, weapons } });

  it("右腕（1番目）なら許可される", () => {
    expect(parse([rifle, validWeapon]).success).toBe(true);
  });

  it("2番目以降はエラー", () => {
    const result = parse([validWeapon, rifle]);
    expect(result.error?.issues[0].path).toEqual(["specs", "weapons", 1, "is_two_handed"]);
  });
});

describe("mergeMobileSuitSpecs", () => {
  const source = {
    ...validMobileSuit.specs,
    missing_parts: ["LEFT_ARM"],
    weapons: [{ ...validWeapon, cooldown_sec: 5, fire_arc_deg: 15 }],
  };

  it("フォームに無い項目を残し、編集した値を優先する", () => {
    const merged = mergeMobileSuitSpecs(
      { ...validMobileSuit.specs, max_hp: 900, weapons: [{ ...validWeapon, power: 480 }] },
      source
    );
    expect(merged).toMatchObject({ max_hp: 900, missing_parts: ["LEFT_ARM"] });
    expect(merged.weapons[0]).toMatchObject({ power: 480, cooldown_sec: 5, fire_arc_deg: 15 });
  });

  it("新規作成と、足した武器では、フォームの値だけを使う", () => {
    expect(mergeMobileSuitSpecs(validMobileSuit.specs, undefined)).toEqual(validMobileSuit.specs);
    const added = { ...validWeapon, id: "new_gun" };
    expect(mergeMobileSuitSpecs({ ...validMobileSuit.specs, weapons: [added] }, source).weapons).toEqual([added]);
  });
});
