import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  getMissingMobileSuitModelNote,
  getMissingWeaponModelNote,
  MODELED_MOBILE_SUIT_IDS,
  MODELED_WEAPON_NAME_PATTERNS,
} from "@/lib/battleModel";

const FRONTEND_MODELS_DIR = path.resolve(
  __dirname,
  "../../../frontend/src/components/BattleViewer/models"
);

// パスを変数で渡し、frontend のコードを admin-tool の型チェックに含めない。
// 含めると、frontend 側の `@/` が admin-tool の src に解決されて型エラーになる。
function importFrontendModel(file: string) {
  return import(/* @vite-ignore */ path.join(FRONTEND_MODELS_DIR, file));
}

describe("frontend の登録内容との一致", () => {
  it("機体の ID が一致する", async () => {
    const { MODELS_BY_MASTER_ID } = await importFrontendModel("index.ts");
    expect([...MODELED_MOBILE_SUIT_IDS].sort()).toEqual(Object.keys(MODELS_BY_MASTER_ID).sort());
  });

  it("武器名のパターンが一致する", async () => {
    const { WEAPON_NAME_PATTERNS } = await importFrontendModel("gear.ts");
    expect(MODELED_WEAPON_NAME_PATTERNS.map(String)).toEqual(
      WEAPON_NAME_PATTERNS.map(([pattern]: [RegExp, string]) => String(pattern))
    );
  });
});

describe("getMissingMobileSuitModelNote", () => {
  it("登録済みの機体は null、未登録の機体は説明を返す", () => {
    expect(getMissingMobileSuitModelNote("zaku_ii")).toBeNull();
    expect(getMissingMobileSuitModelNote("zeong")).toContain("人型");
  });
});

describe("getMissingWeaponModelNote", () => {
  it("武器名で形が決まる武器は null", () => {
    expect(getMissingWeaponModelNote("Beam Rifle", {})).toBeNull();
    expect(getMissingWeaponModelNote("ヒート・ホーク", { is_melee: true })).toBeNull();
  });

  it("形が決まらない武器は、代わりに使う形を説明する", () => {
    expect(getMissingWeaponModelNote("Vulcan", {})).toContain("ライフル");
    expect(getMissingWeaponModelNote("Heat Claw", { is_melee: true })).toContain("剣");
    expect(getMissingWeaponModelNote("Heat Claw", { weapon_type: "MELEE" })).toContain("剣");
  });
});
