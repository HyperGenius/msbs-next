/* frontend/src/types/imageAsset.ts */

/** `public/` に置いた画像。大きさは、画像の元のピクセル数 */
export interface ImageAsset {
  src: string;
  width: number;
  height: number;
}
