/* frontend/src/components/icons/OriginalIcons.tsx */

import { outlineIconProps, type TablerIconProps } from "./TablerIcons";

/*
 * 世界観に合うものが Tabler に無いときに自作したアイコン。
 * 並べても違和感が出ないよう、Tabler と同じ 24x24・線の太さ 2 で描く。
 */

/** カタパルト（出撃） */
export function IconCatapult({ className }: TablerIconProps) {
  return (
    <svg {...outlineIconProps} className={className}>
      <path d="M4 21L9 4" />
      <path d="M20 21L15 4" />
      <path d="M8 20l4 -4l4 4" />
      <path d="M9.5 13.5l2.5 -2.5l2.5 2.5" />
      <path d="M12 7V3" />
    </svg>
  );
}

/** 機体の頭部（ガレージ） */
export function IconMobileSuitHead({ className }: TablerIconProps) {
  return (
    <svg {...outlineIconProps} className={className}>
      <path d="M6 11.5v6l3.5 3.5h5l3.5 -3.5v-6" />
      <path d="M7 8.5a6 6 0 0 1 10 0" />
      <path d="M12 11L3 4.5" />
      <path d="M12 11l9 -6.5" />
      <path d="M12 11v-5" />
      <path d="M8.5 14.5h7" />
      <path d="M10.5 18h3" />
    </svg>
  );
}

/** 戦闘記録（戦績） */
export function IconBattleRecord({ className }: TablerIconProps) {
  return (
    <svg {...outlineIconProps} className={className}>
      <path d="M3 4h18v13h-18z" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
      <path d="M6 10.5h3l2 -3l2.5 6l1.5 -3h3" />
    </svg>
  );
}
