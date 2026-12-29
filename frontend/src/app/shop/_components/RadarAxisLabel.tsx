/** レーダーチャートの軸の名前。幅の狭いチャートでも、文字が切れないように内側へ寄せる。 */

import { useChartWidth } from "recharts";

const FONT_SIZE = 11;

interface RadarAxisLabelProps {
  x: number | string;
  y: number | string;
  payload: { value: string };
}

export default function RadarAxisLabel({ x, y, payload }: RadarAxisLabelProps) {
  // チャートは左右の中央に描く
  const center = (useChartWidth() ?? 0) / 2;
  const labelWidth = payload.value.length * FONT_SIZE;
  const offset = Number(x) - center;
  const isSide = Math.abs(offset) > 1;
  // 左右の名前は、頂点の外側に置く。はみ出す分だけ内側へ戻す
  const ideal = Number(x) + (isSide ? (Math.sign(offset) * labelWidth) / 2 : 0);
  const middle = Math.min(Math.max(ideal, labelWidth / 2), center * 2 - labelWidth / 2);
  // 内側へ戻した名前は、図形に重ならないように上下へ逃がす
  const isShifted = Math.abs(middle - ideal) > 1;
  return (
    <text
      x={middle}
      y={Number(y) + (isShifted ? -6 : 4)}
      textAnchor="middle"
      fill="#00ff41"
      fontSize={FONT_SIZE}
      fontFamily="monospace"
    >
      {payload.value}
    </text>
  );
}
