/* frontend/src/utils/environmentIcons.ts */
import type { ComponentType } from "react";
import {
  IconBuildingSkyscraper,
  IconMountain,
  IconPlanet,
  IconRipple,
  IconTrees,
  type TablerIconProps,
} from "@/components/icons/TablerIcons";

/** アイコンの部品。`<visual.icon className="..." />` のように描く */
export type IconComponent = ComponentType<TablerIconProps>;

/** 環境タイプごとのアイコン。戦域予報と地形適正で同じものを使う */
export const ENVIRONMENT_ICONS: Record<string, IconComponent> = {
  SPACE: IconPlanet,
  GROUND: IconMountain,
  COLONY: IconBuildingSkyscraper,
  UNDERWATER: IconRipple,
  FOREST: IconTrees,
};
