/* frontend/src/components/navItems.ts */

import type { ComponentType } from "react";
import {
  IconBox,
  IconFileCertificate,
  IconUser,
  IconUsers,
  type TablerIconProps,
} from "@/components/icons/TablerIcons";
import { IconBattleRecord, IconCatapult, IconMobileSuitHead } from "@/components/icons/OriginalIcons";

/** ナビの行き先。PC のヘッダーとスマートフォンの下部ナビで共用する */
export type NavItem = {
  href: string;
  label: string;
  Icon: ComponentType<TablerIconProps>;
};

/** スマートフォンの下部ナビに常に出す行き先 */
export const MAIN_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "出撃", Icon: IconCatapult },
  { href: "/garage", label: "ガレージ", Icon: IconMobileSuitHead },
  { href: "/shop", label: "ショップ", Icon: IconBox },
  { href: "/history", label: "戦績", Icon: IconBattleRecord },
];

const PILOT: NavItem = { href: "/pilot", label: "パイロット", Icon: IconUser };
const SUB_NAV_ITEMS: NavItem[] = [
  { href: "/team", label: "チーム", Icon: IconUsers },
  { href: "/collection", label: "図鑑", Icon: IconFileCertificate },
];

/** スマートフォンの下部ナビのメニューに入れる行き先 */
export const MENU_NAV_ITEMS: NavItem[] = [PILOT, ...SUB_NAV_ITEMS];

/** PC のヘッダーに出す行き先。パイロットへは、レベルやクレジットの表示から移動する */
export const HEADER_NAV_ITEMS: NavItem[] = [...MAIN_NAV_ITEMS, ...SUB_NAV_ITEMS];

/** 今いるページか。下の階層（`/garage/engineering` など）にいるときも含める */
export function isCurrentPage(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
