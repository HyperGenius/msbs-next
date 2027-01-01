/* frontend/src/types/character.ts */
import type { ImageAsset } from "./imageAsset";

/** 場面で話す人物。DB などに移せるよう、JSON にできる値だけを持つ */
export interface Character {
  id: string;
  name: string;
  /** 役割の呼び名。名前と一緒に読み上げる */
  role: string;
  /** 上半身の絵。無ければ仮の絵を出す */
  portrait?: ImageAsset;
}
