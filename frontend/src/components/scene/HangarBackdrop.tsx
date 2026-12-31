/* frontend/src/components/scene/HangarBackdrop.tsx */

// 奥の一点から手前へ広がる床の線
const FLOOR_LINES = Array.from({ length: 17 }, (_, k) => {
  const offset = k - 8;
  return `M${720 + offset * 42} 470L${720 + offset * 260} 900`;
}).join("");

/** 整備用の足場。x の位置から、dir の向きに筋交いを組む */
const scaffold = (x: number, dir: 1 | -1) =>
  `M${x} 470V60M${x + 30 * dir} 470V60` +
  Array.from({ length: 6 }, (_, k) => `M${x} ${100 + k * 60}H${x + 30 * dir}L${x} ${160 + k * 60}`).join("");

/** 壁沿いの通路と手すり */
const catwalk = (from: number, to: number) =>
  `M${from} 215H${to}M${from} 250H${to}M${from} 262H${to}` +
  Array.from({ length: 5 }, (_, k) => `M${from + 60 + k * 100} 215v35`).join("");

/** ガレージの背景。奥に出撃用の扉がある格納庫 */
export default function HangarBackdrop() {
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-[#040807] via-[#0a1c17] via-50% to-[#050505] to-90%">
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
        stroke="#00ff41"
        strokeWidth={1.5}
        className="absolute inset-0 w-full h-full"
      >
        <path d="M600 470V90H840V470" fill="#07151a" stroke="#00f0ff" strokeOpacity={0.45} />
        <path d="M720 90V470M600 185H840M600 280H840M600 375H840" stroke="#00f0ff" strokeOpacity={0.18} />
        <path d={`M0 470H1440M0 510H1440M0 570H1440M0 670H1440M0 800H1440${FLOOR_LINES}`} strokeOpacity={0.16} />
        <path
          d={`M0 60H1440M0 80H1440${scaffold(510, 1)}${scaffold(930, -1)}${catwalk(0, 510)}${catwalk(930, 1440)}`}
          strokeOpacity={0.3}
        />
        {/* 床の警告線 */}
        <path d="M560 480H880" stroke="#ffb000" strokeOpacity={0.5} strokeWidth={5} strokeDasharray="16 12" />
        {/* 天井の照明 */}
        <path
          d="M300 70h60M620 70h60M760 70h60M1080 70h60"
          stroke="#c9f8fc"
          strokeOpacity={0.6}
          strokeWidth={4}
          className="scene-twinkle"
        />
      </svg>
    </div>
  );
}
