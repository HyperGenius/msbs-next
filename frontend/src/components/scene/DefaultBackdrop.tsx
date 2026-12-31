/* frontend/src/components/scene/DefaultBackdrop.tsx */

// 奥の一点から手前へ広がる床の線
const FLOOR_LINES = Array.from({ length: 17 }, (_, k) => {
  const offset = k - 8;
  return `M${720 + offset * 42} 430L${720 + offset * 260} 900`;
}).join("");

/** 共通の背景。専用の絵が無い場所で使う、艦内のブリーフィングルーム */
export default function DefaultBackdrop() {
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-[#040807] via-[#0a1c17] via-45% to-[#050505] to-85%">
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
        stroke="#00ff41"
        strokeWidth={1.5}
        className="absolute inset-0 w-full h-full"
      >
        <path d="M0 430H1440M0 470H1440M0 530H1440M0 630H1440M0 780H1440" strokeOpacity={0.14} />
        <path d={FLOOR_LINES} strokeOpacity={0.14} />
        {/* 壁の柱と天井の梁 */}
        <path
          d="M500 430V110L420 0M940 430V110L1020 0M500 110H940M240 430V60L190 0M1200 430V60L1250 0M240 60L500 110M1200 60L940 110"
          strokeOpacity={0.28}
        />
        {/* 正面のモニター */}
        <path d="M560 150H880L900 170V360L880 380H560L540 360V170z" fill="#07151a" stroke="#00f0ff" strokeOpacity={0.5} />
        <g stroke="#00f0ff" className="scene-twinkle">
          <path d="M560 265H880M720 165V365" strokeOpacity={0.2} />
          <circle cx={720} cy={265} r={40} strokeOpacity={0.35} />
          <circle cx={720} cy={265} r={80} strokeOpacity={0.35} strokeDasharray="5 8" />
        </g>
      </svg>
    </div>
  );
}
