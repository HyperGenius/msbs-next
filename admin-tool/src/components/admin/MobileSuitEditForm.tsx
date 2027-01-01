/* frontend/src/components/admin/MobileSuitEditForm.tsx */
"use client";

import { useEffect } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MasterMobileSuit, StarterFaction } from "@/types/admin";
import { defaultBlueprintSettings } from "@/lib/blueprint";
import { firstErrorMessage } from "@/lib/technology";
import { terrainAdaptabilitySchema } from "@/lib/theater";
import EnRecoveryHint from "./EnRecoveryHint";
import TerrainAdaptabilityFields from "./TerrainAdaptabilityFields";
import BlueprintSettingsFields, {
  blueprintFormSchema,
  nullableNumberOptions,
  toBlueprintFormValues,
} from "./BlueprintSettingsFields";

// ============================================================
// Zod バリデーションスキーマ
// ============================================================

/** 最高速度 (m/s) の既定値（backend の DEFAULT_MAX_SPEED と同じ） */
export const DEFAULT_MAX_SPEED = 80;

export const weaponSchema = z.object({
  id: z.string().min(1, "Weapon ID is required").regex(/^[a-z0-9_]+$/, "Weapon ID must be snake_case alphanumeric"),
  name: z.string().min(1, "Weapon name is required"),
  power: z.number({ message: "Must be a number" }).int().positive("Must be > 0"),
  range: z.number({ message: "Must be a number" }).positive("Must be > 0"),
  accuracy: z.number({ message: "Must be a number" }).min(0).max(100, "Must be 0-100"),
  type: z.enum(["BEAM", "PHYSICAL"]),
  optimal_range: z.number({ message: "Must be a number" }).nonnegative(),
  decay_rate: z.number({ message: "Must be a number" }).nonnegative(),
  is_melee: z.boolean(),
  is_two_handed: z.boolean(),
  max_ammo: z.number().int().nonnegative().nullable().optional(),
  en_cost: z.number().int().nonnegative().optional(),
  cool_down_turn: z.number().int().nonnegative().optional(),
  required_beam_generator_lv: z.number({ message: "Must be a number" }).int().nonnegative().optional(),
});

/** 両手持ちの武器が、右腕（先頭のスロット）にだけあることを検証する。 */
export function refineTwoHandedWeapons(
  weapons: { is_two_handed: boolean }[],
  weaponsPath: string[],
  ctx: z.RefinementCtx
) {
  weapons.forEach((w, index) => {
    if (index === 0 || !w.is_two_handed) return;
    ctx.addIssue({
      code: "custom",
      message: "両手持ちの武器は右腕（1番目）にだけ装備できます",
      path: [...weaponsPath, index, "is_two_handed"],
    });
  });
}

export const masterMobileSuitSchema = z
  .object({
    id: z
      .string()
      .min(1, "ID is required")
      .regex(/^[a-z0-9_]+$/, "ID must be lowercase alphanumeric with underscores (snake_case)"),
    name: z.string().min(1, "Name is required"),
    name_ja: z.string(),
    model_number: z.string(),
    price: z.number({ message: "Must be a number" }).int().nonnegative("Must be ≥ 0"),
    faction: z.string(),
    description: z.string(),
    weapon_slot_count: z.number({ message: "Must be a number" }).int().min(1, "Must be ≥ 1"),
    beam_generator_lv: z.number({ message: "Must be a number" }).int().nonnegative("Must be ≥ 0"),
    flavor_text: z.string().nullable().optional(),
    is_trainer: z.boolean(),
    // 空文字は「配らない」。送信時に null にする
    starter_faction: z.enum(["", "FEDERATION", "ZEON"]),
    specs: z.object({
      max_hp: z.number({ message: "Must be a number" }).int().positive("Must be > 0"),
      armor: z.number({ message: "Must be a number" }).int().nonnegative(),
      mobility: z.number({ message: "Must be a number" }).positive("Must be > 0"),
      sensor_range: z.number({ message: "Must be a number" }).positive(),
      beam_resistance: z.number({ message: "Must be a number" }).min(0).max(1),
      physical_resistance: z.number({ message: "Must be a number" }).min(0).max(1),
      max_en: z.number({ message: "Must be a number" }).int().nonnegative(),
      en_recovery: z.number({ message: "Must be a number" }).int().nonnegative(),
      melee_aptitude: z.number({ message: "Must be a number" }).positive(),
      shooting_aptitude: z.number({ message: "Must be a number" }).positive(),
      accuracy_bonus: z.number({ message: "Must be a number" }),
      evasion_bonus: z.number({ message: "Must be a number" }),
      acceleration_bonus: z.number({ message: "Must be a number" }).positive(),
      turning_bonus: z.number({ message: "Must be a number" }).positive(),
      max_speed: z.number({ message: "Must be a number" }).positive("Must be > 0"),
      weapons: z.array(weaponSchema).min(1, "At least one weapon is required"),
      terrain_adaptability: terrainAdaptabilitySchema,
    }),
    blueprint: blueprintFormSchema,
  })
  .superRefine((data, ctx) => {
    if (data.starter_faction && !data.is_trainer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only trainers can be distributed at pilot registration",
        path: ["starter_faction"],
      });
    }
    if (data.specs.weapons.length > data.weapon_slot_count) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Number of weapons (${data.specs.weapons.length}) exceeds weapon slot count (${data.weapon_slot_count})`,
        path: ["weapon_slot_count"],
      });
    }
    refineTwoHandedWeapons(data.specs.weapons, ["specs", "weapons"], ctx);
    data.specs.weapons.forEach((w, index) => {
      const requiredLv = w.required_beam_generator_lv ?? 0;
      if (w.type === "BEAM" && requiredLv > data.beam_generator_lv) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Requires beam generator Lv ${requiredLv}, but mobile suit's Lv is ${data.beam_generator_lv}`,
          path: ["specs", "weapons", index, "required_beam_generator_lv"],
        });
      }
    });
  });

export type MobileSuitFormValues = z.infer<typeof masterMobileSuitSchema>;

/** 送信する値。練習機は設計図を持たないため blueprint を送らない */
export type MobileSuitSubmitValues = Omit<MobileSuitFormValues, "starter_faction" | "blueprint"> & {
  starter_faction: StarterFaction | null;
  blueprint?: MobileSuitFormValues["blueprint"];
};

/**
 * フォームで扱わない項目（再使用待ち・射撃可能弧など）を、編集前の値から引き継ぐ。
 * 保存ではスペックを丸ごと置き換えるため、引き継がないと既定値に戻る。
 */
export function mergeMobileSuitSpecs(
  specs: MobileSuitFormValues["specs"],
  source: MasterMobileSuit["specs"] | undefined
): MobileSuitFormValues["specs"] {
  const weaponsById = new Map(source?.weapons.map((w) => [w.id, w]));
  return {
    ...source,
    ...specs,
    weapons: specs.weapons.map((w) => ({ ...weaponsById.get(w.id), ...w })),
  };
}

// ============================================================
// コンポーネント
// ============================================================

interface MobileSuitEditFormProps {
  /** 編集対象機体（null の場合は新規作成モード） */
  initialData: MasterMobileSuit | null;
  /** idフィールドを編集不可にする（既存機体の更新時） */
  lockId?: boolean;
  onSubmit: (values: MobileSuitSubmitValues) => Promise<void>;
  onCancel: () => void;
  /** 保存済みの値を作成済みの機体へ反映する。渡さなければボタンを出さない */
  onSyncOwned?: () => void;
  isSubmitting?: boolean;
  isSyncLoading?: boolean;
}

const defaultWeapon: MobileSuitFormValues["specs"]["weapons"][0] = {
  id: "",
  name: "",
  power: 100,
  range: 400,
  accuracy: 60,
  type: "PHYSICAL",
  optimal_range: 300,
  decay_rate: 0.08,
  is_melee: false,
  is_two_handed: false,
  en_cost: 0,
  cool_down_turn: 0,
  required_beam_generator_lv: 0,
};

const defaultValues: MobileSuitFormValues = {
  id: "",
  name: "",
  name_ja: "",
  model_number: "",
  price: 500,
  faction: "",
  description: "",
  weapon_slot_count: 1,
  beam_generator_lv: 0,
  flavor_text: "",
  is_trainer: false,
  starter_faction: "",
  specs: {
    max_hp: 800,
    armor: 50,
    mobility: 1.0,
    sensor_range: 500,
    beam_resistance: 0,
    physical_resistance: 0,
    max_en: 1000,
    en_recovery: 100,
    melee_aptitude: 1.0,
    shooting_aptitude: 1.0,
    accuracy_bonus: 0,
    evasion_bonus: 0,
    acceleration_bonus: 1.0,
    turning_bonus: 1.0,
    max_speed: DEFAULT_MAX_SPEED,
    weapons: [{ ...defaultWeapon }],
    terrain_adaptability: {},
  },
  blueprint: toBlueprintFormValues(null),
};

function toFormValues(ms: MasterMobileSuit): MobileSuitFormValues {
  return {
    id: ms.id,
    name: ms.name,
    name_ja: ms.name_ja ?? "",
    model_number: ms.model_number ?? "",
    price: ms.price,
    faction: ms.faction ?? "",
    description: ms.description,
    weapon_slot_count: ms.weapon_slot_count ?? 1,
    beam_generator_lv: ms.beam_generator_lv ?? 0,
    flavor_text: ms.flavor_text ?? "",
    is_trainer: ms.is_trainer,
    starter_faction: ms.starter_faction ?? "",
    specs: {
      max_hp: ms.specs.max_hp,
      armor: ms.specs.armor,
      mobility: ms.specs.mobility,
      sensor_range: ms.specs.sensor_range ?? 500,
      beam_resistance: ms.specs.beam_resistance ?? 0,
      physical_resistance: ms.specs.physical_resistance ?? 0,
      max_en: ms.specs.max_en ?? 1000,
      en_recovery: ms.specs.en_recovery ?? 100,
      melee_aptitude: ms.specs.melee_aptitude ?? 1.0,
      shooting_aptitude: ms.specs.shooting_aptitude ?? 1.0,
      accuracy_bonus: ms.specs.accuracy_bonus ?? 0,
      evasion_bonus: ms.specs.evasion_bonus ?? 0,
      acceleration_bonus: ms.specs.acceleration_bonus ?? 1.0,
      turning_bonus: ms.specs.turning_bonus ?? 1.0,
      max_speed: ms.specs.max_speed ?? DEFAULT_MAX_SPEED,
      weapons: ms.specs.weapons.map((w) => ({
        id: w.id,
        name: w.name,
        power: w.power,
        range: w.range,
        accuracy: w.accuracy,
        type: (w.type ?? "PHYSICAL") as "BEAM" | "PHYSICAL",
        optimal_range: w.optimal_range ?? 300,
        decay_rate: w.decay_rate ?? 0.08,
        is_melee: w.is_melee ?? false,
        is_two_handed: w.is_two_handed ?? false,
        max_ammo: w.max_ammo ?? null,
        en_cost: w.en_cost ?? 0,
        cool_down_turn: w.cool_down_turn ?? 0,
        required_beam_generator_lv: w.required_beam_generator_lv ?? 0,
      })),
      terrain_adaptability: { ...(ms.specs.terrain_adaptability ?? {}) },
    },
    blueprint: toBlueprintFormValues(ms.blueprint),
  };
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <p className="mt-0.5 text-xs text-red-400">{msg}</p>;
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-xs text-[#ffb000]/80 mb-0.5">{children}</label>;
}

function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full bg-[#0a0a0a] border border-[#00ff41]/30 text-[#00ff41] px-2 py-1 text-sm font-mono focus:outline-none focus:border-[#00ff41] disabled:opacity-50 ${className ?? ""}`}
    />
  );
}

export default function MobileSuitEditForm({
  initialData,
  lockId = false,
  onSubmit,
  onCancel,
  onSyncOwned,
  isSubmitting = false,
  isSyncLoading = false,
}: MobileSuitEditFormProps) {
  "use no memo";
  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isDirty },
  } = useForm<MobileSuitFormValues>({
    resolver: zodResolver(masterMobileSuitSchema),
    defaultValues: initialData ? toFormValues(initialData) : defaultValues,
  });

  const { fields, append, remove } = useFieldArray({ control, name: "specs.weapons" });
  const price = watch("price");
  const isTrainer = watch("is_trainer");
  const enRecovery = watch("specs.en_recovery");

  useEffect(() => {
    reset(initialData ? toFormValues(initialData) : defaultValues);
  }, [initialData, reset]);

  const inputCls = "w-full bg-[#0a0a0a] border border-[#00ff41]/30 text-[#00ff41] px-2 py-1 text-sm font-mono focus:outline-none focus:border-[#00ff41]";
  const sectionTitle = "text-xs font-bold text-[#ffb000] uppercase tracking-wider mb-2 border-b border-[#ffb000]/20 pb-1";

  // 未入力（空文字・前後空白のみ）は DB 上「未設定」を表す null に正規化してから送信する
  function handleFormSubmit(values: MobileSuitFormValues) {
    const trimmedFlavorText = values.flavor_text?.trim();
    return onSubmit({
      ...values,
      specs: mergeMobileSuitSpecs(values.specs, initialData?.specs),
      flavor_text: trimmedFlavorText ? trimmedFlavorText : null,
      starter_faction: values.starter_faction || null,
      blueprint: values.is_trainer ? undefined : values.blueprint,
    });
  }

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      className="space-y-4 text-[#00ff41] font-mono"
    >
      {/* 基本情報 */}
      <div>
        <p className={sectionTitle}>基本情報</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>ID (snake_case)</Label>
            <Input {...register("id")} disabled={lockId} placeholder="rx_78_2" />
            <FieldError msg={errors.id?.message} />
          </div>
          <div>
            <Label>名前</Label>
            <Input {...register("name")} placeholder="RX-78-2 Gundam" />
            <FieldError msg={errors.name?.message} />
          </div>
          <div>
            <Label>日本語名</Label>
            <Input {...register("name_ja")} placeholder="ガンダム" />
            <FieldError msg={errors.name_ja?.message} />
          </div>
          <div>
            <Label>型番</Label>
            <Input {...register("model_number")} placeholder="RGM-79" />
            <FieldError msg={errors.model_number?.message} />
          </div>
          <div>
            <Label>価格 (C)</Label>
            <Input
              type="number"
              {...register("price", { valueAsNumber: true })}
            />
            <FieldError msg={errors.price?.message} />
          </div>
          <div>
            <Label>武器スロット数</Label>
            <Input
              type="number"
              min={1}
              {...register("weapon_slot_count", { valueAsNumber: true })}
            />
            <FieldError msg={errors.weapon_slot_count?.message} />
          </div>
          <div>
            <Label>ビームジェネレータLv</Label>
            <Input
              type="number"
              min={0}
              {...register("beam_generator_lv", { valueAsNumber: true })}
            />
            <FieldError msg={errors.beam_generator_lv?.message} />
          </div>
          <div>
            <Label>勢力</Label>
            <Controller
              control={control}
              name="faction"
              render={({ field }) => (
                <select
                  {...field}
                  className={`${inputCls} bg-[#0a0a0a]`}
                >
                  <option value="">— 選択なし —</option>
                  <option value="FEDERATION">FEDERATION</option>
                  <option value="ZEON">ZEON</option>
                </select>
              )}
            />
            <FieldError msg={errors.faction?.message} />
          </div>
          <div className="col-span-2">
            <Label>説明</Label>
            <textarea
              {...register("description")}
              rows={2}
              className={`${inputCls} resize-none`}
            />
            <FieldError msg={errors.description?.message} />
          </div>
          <div className="col-span-2">
            <Label>フレーバーテキスト（購入画面表示用、1〜2行推奨）</Label>
            <textarea
              {...register("flavor_text")}
              rows={2}
              placeholder="設定・搭乗適性コメントなど"
              className={`${inputCls} resize-none`}
            />
            <FieldError msg={errors.flavor_text?.message} />
          </div>
        </div>
      </div>

      {/* スペック */}
      <div>
        <p className={sectionTitle}>スペック</p>
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              ["specs.max_hp", "最大 HP"],
              ["specs.armor", "装甲"],
              ["specs.sensor_range", "索敵範囲"],
              ["specs.max_en", "最大 EN"],
              ["specs.en_recovery", "EN 回復量 (/秒)"],
            ] as const
          ).map(([name, label]) => (
            <div key={name}>
              <Label>{label}</Label>
              <Input type="number" {...register(name, { valueAsNumber: true })} />
              {name === "specs.en_recovery" && <EnRecoveryHint value={enRecovery} />}
              <FieldError msg={
                name === "specs.max_hp" ? errors.specs?.max_hp?.message
                : name === "specs.armor" ? errors.specs?.armor?.message
                : name === "specs.max_en" ? errors.specs?.max_en?.message
                : name === "specs.en_recovery" ? errors.specs?.en_recovery?.message
                : errors.specs?.sensor_range?.message
              } />
            </div>
          ))}
          {(
            [
              ["specs.mobility", "機動性"],
              ["specs.beam_resistance", "ビーム耐性 (0-1)"],
              ["specs.physical_resistance", "実弾耐性 (0-1)"],
              ["specs.melee_aptitude", "格闘適性"],
              ["specs.shooting_aptitude", "射撃適性"],
              ["specs.accuracy_bonus", "命中補正"],
              ["specs.evasion_bonus", "回避補正"],
              ["specs.acceleration_bonus", "加速補正"],
              ["specs.turning_bonus", "旋回補正"],
              ["specs.max_speed", "最高速度 (m/s)"],
            ] as const
          ).map(([name, label]) => (
            <div key={name}>
              <Label>{label}</Label>
              <Input type="number" step="0.01" {...register(name, { valueAsNumber: true })} />
              <FieldError msg={
                name === "specs.mobility" ? errors.specs?.mobility?.message
                : name === "specs.beam_resistance" ? errors.specs?.beam_resistance?.message
                : name === "specs.physical_resistance" ? errors.specs?.physical_resistance?.message
                : name === "specs.melee_aptitude" ? errors.specs?.melee_aptitude?.message
                : name === "specs.shooting_aptitude" ? errors.specs?.shooting_aptitude?.message
                : name === "specs.accuracy_bonus" ? errors.specs?.accuracy_bonus?.message
                : name === "specs.evasion_bonus" ? errors.specs?.evasion_bonus?.message
                : name === "specs.acceleration_bonus" ? errors.specs?.acceleration_bonus?.message
                : name === "specs.max_speed" ? errors.specs?.max_speed?.message
                : errors.specs?.turning_bonus?.message
              } />
            </div>
          ))}
        </div>
      </div>

      {/* 武装 */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className={`${sectionTitle} flex-1`}>武装</p>
          <button
            type="button"
            onClick={() => append({ ...defaultWeapon })}
            className="text-xs text-[#00ff41] border border-[#00ff41]/40 px-2 py-0.5 hover:border-[#00ff41] ml-4"
          >
            + 追加
          </button>
        </div>
        {errors.specs?.weapons?.message && (
          <p className="text-xs text-red-400 mb-2">{errors.specs.weapons.message}</p>
        )}
        <div className="space-y-4">
          {fields.map((field, index) => (
            <div
              key={field.id}
              className="border border-[#00ff41]/20 p-3 bg-[#080808]"
            >
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs text-[#ffb000]/60">武器 #{index + 1}</span>
                {fields.length > 1 && (
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    className="text-xs text-red-400 hover:text-red-300"
                  >
                    削除
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label>ID (snake_case)</Label>
                  <Input {...register(`specs.weapons.${index}.id`)} placeholder="beam_rifle" />
                  <FieldError msg={errors.specs?.weapons?.[index]?.id?.message} />
                </div>
                <div className="col-span-2">
                  <Label>名前</Label>
                  <Input {...register(`specs.weapons.${index}.name`)} placeholder="Beam Rifle" />
                  <FieldError msg={errors.specs?.weapons?.[index]?.name?.message} />
                </div>
                <div>
                  <Label>威力</Label>
                  <Input type="number" {...register(`specs.weapons.${index}.power`, { valueAsNumber: true })} />
                  <FieldError msg={errors.specs?.weapons?.[index]?.power?.message} />
                </div>
                <div>
                  <Label>射程</Label>
                  <Input type="number" {...register(`specs.weapons.${index}.range`, { valueAsNumber: true })} />
                  <FieldError msg={errors.specs?.weapons?.[index]?.range?.message} />
                </div>
                <div>
                  <Label>命中率 (%)</Label>
                  <Input type="number" {...register(`specs.weapons.${index}.accuracy`, { valueAsNumber: true })} />
                  <FieldError msg={errors.specs?.weapons?.[index]?.accuracy?.message} />
                </div>
                <div>
                  <Label>種別</Label>
                  <Controller
                    control={control}
                    name={`specs.weapons.${index}.type`}
                    render={({ field }) => (
                      <select {...field} className={`${inputCls} bg-[#0a0a0a]`}>
                        <option value="PHYSICAL">PHYSICAL</option>
                        <option value="BEAM">BEAM</option>
                      </select>
                    )}
                  />
                </div>
                <div>
                  <Label>最適射程</Label>
                  <Input type="number" step="0.1" {...register(`specs.weapons.${index}.optimal_range`, { valueAsNumber: true })} />
                </div>
                <div>
                  <Label>減衰係数</Label>
                  <Input type="number" step="0.01" {...register(`specs.weapons.${index}.decay_rate`, { valueAsNumber: true })} />
                </div>
                <div>
                  <Label>要求ビームジェネレータLv</Label>
                  <Input
                    type="number"
                    min={0}
                    {...register(`specs.weapons.${index}.required_beam_generator_lv`, { valueAsNumber: true })}
                  />
                  <FieldError msg={errors.specs?.weapons?.[index]?.required_beam_generator_lv?.message} />
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <Controller
                    control={control}
                    name={`specs.weapons.${index}.is_melee`}
                    render={({ field }) => (
                      <input
                        type="checkbox"
                        id={`is_melee_${index}`}
                        checked={field.value}
                        onChange={field.onChange}
                        className="accent-[#00ff41]"
                      />
                    )}
                  />
                  <label htmlFor={`is_melee_${index}`} className="text-xs text-[#00ff41]/80">
                    近接武器
                  </label>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <Controller
                    control={control}
                    name={`specs.weapons.${index}.is_two_handed`}
                    render={({ field }) => (
                      <input
                        type="checkbox"
                        id={`is_two_handed_${index}`}
                        checked={field.value}
                        onChange={field.onChange}
                        className="accent-[#00ff41]"
                      />
                    )}
                  />
                  <label htmlFor={`is_two_handed_${index}`} className="whitespace-nowrap text-xs text-[#00ff41]/80">
                    両手持ち
                  </label>
                  <FieldError msg={errors.specs?.weapons?.[index]?.is_two_handed?.message} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 地形適正 */}
      <div>
        <p className={sectionTitle}>地形適正</p>
        <Controller
          control={control}
          name="specs.terrain_adaptability"
          render={({ field }) => (
            <TerrainAdaptabilityFields
              value={field.value}
              onChange={field.onChange}
              error={firstErrorMessage(errors.specs?.terrain_adaptability)}
            />
          )}
        />
      </div>

      {/* 練習機 */}
      <div>
        <p className={sectionTitle}>練習機（初期支給機体）</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_trainer"
              {...register("is_trainer")}
              disabled={lockId}
              className="accent-[#00ff41] disabled:opacity-50"
            />
            <label htmlFor="is_trainer" className="text-xs text-[#00ff41]/80">
              練習機にする
            </label>
          </div>
          <div>
            <Label>パイロット登録時に配る勢力</Label>
            <Controller
              control={control}
              name="starter_faction"
              render={({ field }) => (
                <select
                  {...field}
                  disabled={!isTrainer}
                  className={`${inputCls} bg-[#0a0a0a] disabled:opacity-50`}
                >
                  <option value="">— 配らない —</option>
                  <option value="FEDERATION">FEDERATION</option>
                  <option value="ZEON">ZEON</option>
                </select>
              )}
            />
            <FieldError msg={errors.starter_faction?.message} />
          </div>
        </div>
        <p className="mt-1 text-xs text-[#00ff41]/40">
          練習機はショップに並ばず、設計図を持たない。練習機かどうかは作成後に変更できない。
          配る勢力を設定すると、その勢力に配っていた練習機の設定は外れる
        </p>
      </div>

      {/* 設計図 */}
      {!isTrainer && (
        <div>
          <p className={sectionTitle}>設計図</p>
          <Controller
            control={control}
            name="blueprint.tech_requirements"
            render={({ field }) => (
              <BlueprintSettingsFields
                standardIssueField={register("blueprint.is_standard_issue")}
                creditValueField={register("blueprint.duplicate_credit_value", nullableNumberOptions)}
                creditValueError={errors.blueprint?.duplicate_credit_value?.message}
                defaultCreditValue={
                  initialData ? null : defaultBlueprintSettings(Number.isFinite(price) ? price : 0).duplicate_credit_value
                }
                techRequirements={field.value}
                onTechRequirementsChange={field.onChange}
                techRequirementsError={firstErrorMessage(errors.blueprint?.tech_requirements)}
              />
            )}
          />
        </div>
      )}

      {/* ボタン */}
      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 bg-[#00ff41]/10 border border-[#00ff41] text-[#00ff41] py-2 text-sm font-bold hover:bg-[#00ff41]/20 disabled:opacity-50 transition-colors"
        >
          {isSubmitting ? "保存中..." : "保存"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 bg-transparent border border-[#00ff41]/30 text-[#00ff41]/60 py-2 text-sm hover:border-[#00ff41]/60 transition-colors"
        >
          キャンセル
        </button>
      </div>
      {onSyncOwned && (
        <button
          type="button"
          onClick={onSyncOwned}
          disabled={isDirty || isSubmitting || isSyncLoading}
          className="w-full border border-[#00f0ff]/60 text-[#00f0ff] py-2 text-sm hover:bg-[#00f0ff]/10 disabled:opacity-50 disabled:hover:bg-transparent transition-colors"
        >
          {isDirty
            ? "保存すると、作成済みの機体にも反映できます"
            : isSyncLoading
              ? "差分を確認中..."
              : "作成済みの機体にも反映"}
        </button>
      )}
    </form>
  );
}
