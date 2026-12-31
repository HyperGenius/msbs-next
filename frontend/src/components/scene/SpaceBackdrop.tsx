/* frontend/src/components/scene/SpaceBackdrop.tsx */

// 位置を式で決め、毎回同じ星空にする
const STARS = Array.from({ length: 220 }, (_, k) => ({
  cx: (k * 137.5) % 1440,
  cy: (k * k * 7.5 + k * 31) % 900,
  r: k % 7 ? 0.9 : 1.8,
  opacity: 0.25 + (k % 5) * 0.13,
}));

const ROCK_OUTLINE =
  "M-92-18L-60-62L-8-78L52-60L94-22L88 24L44 62L-14 72L-68 46z";

/** 宇宙の背景。星空に、照準を合わせた小惑星を浮かべる */
export default function SpaceBackdrop() {
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-[#03080c] via-[#06202a] via-45% to-[#050505] to-75%">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 w-full h-full" fill="#c9f8fc">
        {/* またたきの位相をずらすため、2つの組に分ける */}
        {[0, 1].map((group) => (
          <g key={group} className={group ? "scene-twinkle-late" : "scene-twinkle"}>
            {STARS.filter((_, k) => k % 2 === group).map((star, k) => (
              <circle key={k} {...star} />
            ))}
          </g>
        ))}
      </svg>
      <svg
        viewBox="-140 -120 280 240"
        fill="none"
        strokeLinejoin="round"
        className="absolute left-[60%] top-[85px] w-[280px] -translate-x-1/2 md:left-[55%] md:top-[70px] md:w-[440px]"
      >
        <g className="scene-drift">
          <path d={ROCK_OUTLINE} fill="#0b1f24" />
          <path d="M-92-18L-60-62L-8-78L-22-20L-68 46z" fill="#12343b" />
          <path d="M-8-78L52-60L34-12L-22-20z" fill="#0f2a30" />
          <path
            d={`${ROCK_OUTLINE}M-22-20L-8-78M-22-20L-92-18M-22-20L-68 46M-22-20L34-12L52-60M34-12L94-22M34-12L44 62M34-12L-14 72L-22-20`}
            stroke="#00f0ff"
            strokeOpacity={0.5}
            strokeWidth={1.3}
          />
          <path d="M6 14h.01M16 20h.01M-4 22h.01M60 8h.01" stroke="#ffb000" strokeWidth={4.5} strokeLinecap="round" />
        </g>
        <ellipse rx={130} ry={34} stroke="#00ff41" strokeOpacity={0.28} strokeDasharray="4 7" />
        <path
          d="M-125-100v-14h14M125-100v-14h-14M-125 90v14h14M125 90v14h-14"
          stroke="#00ff41"
          strokeOpacity={0.3}
          strokeWidth={2}
        />
      </svg>
    </div>
  );
}
