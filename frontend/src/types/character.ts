/* frontend/src/types/character.ts */

/** 場面で話す人物。DB などに移せるよう、JSON にできる値だけを持つ */
export interface Character {
  id: string;
  name: string;
  /** 役割の呼び名。名前と一緒に読み上げる */
  role: string;
  /** 上半身の絵。`public/` に置いた画像のパスと、画像の元の大きさ。無ければ仮の絵を出す */
  portrait?: { src: string; width: number; height: number };
}
