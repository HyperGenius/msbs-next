/* frontend/src/components/icons/TablerIcons.tsx */

/*
 * Tabler Icons (https://tabler.io/icons, MIT License) のパスをローカルに複製したもの。
 * frontend/CLAUDE.md の方針(アイコンライブラリ非導入)に従い、依存追加ではなくSVGパスの
 * インライン実装で統一する。アバター・ボトムナビ等、UI全体で同一セットのみを使用すること。
 * 基本は outline。再生ボタンのような操作記号だけ filled を使う。
 */

export type TablerIconProps = {
  className?: string;
};

/** 文章の行に置くアイコンの大きさと位置。文字の大きさに合わせて伸び縮みする */
export const INLINE_ICON = "inline-block w-[1em] h-[1em] align-[-0.125em]";

const baseProps = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** filled（塗りつぶし）のアイコン用 */
const filledProps = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "currentColor",
  "aria-hidden": true,
};

export function IconHome({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M5 12l-2 0l9 -9l9 9l-2 0" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" />
      <path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" />
    </svg>
  );
}

export function IconTool({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5" />
    </svg>
  );
}

export function IconShoppingCart({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M6 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
      <path d="M17 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
      <path d="M17 17h-11v-14h-2" />
      <path d="M6 5l14 1l-1 7h-13" />
    </svg>
  );
}

export function IconHistory({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M12 8l0 4l2 2" />
      <path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5" />
    </svg>
  );
}

export function IconUsers({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M9 7m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" />
      <path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      <path d="M21 21v-2a4 4 0 0 0 -3 -3.85" />
    </svg>
  );
}

export function IconUser({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0" />
      <path d="M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" />
    </svg>
  );
}

export function IconMenu2({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M4 6l16 0" />
      <path d="M4 12l16 0" />
      <path d="M4 18l16 0" />
    </svg>
  );
}

export function IconFileCertificate({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M14 3v4a1 1 0 0 0 1 1h4" />
      <path d="M5 8v-3a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2h-5" />
      <path d="M6 14m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
      <path d="M4.5 17l-1.5 5l3 -1.5l3 1.5l-1.5 -5" />
    </svg>
  );
}

export function IconCpu({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M5 5m0 1a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1z" />
      <path d="M9 9h6v6h-6z" />
      <path d="M3 10h2" />
      <path d="M3 14h2" />
      <path d="M10 3v2" />
      <path d="M14 3v2" />
      <path d="M21 10h-2" />
      <path d="M21 14h-2" />
      <path d="M14 21v-2" />
      <path d="M10 21v-2" />
    </svg>
  );
}

export function IconPlayerStopFilled({ className }: TablerIconProps) {
  return (
    <svg {...filledProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M17 4h-10a3 3 0 0 0 -3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3 -3v-10a3 3 0 0 0 -3 -3z" />
    </svg>
  );
}

export function IconPlayerPlayFilled({ className }: TablerIconProps) {
  return (
    <svg {...filledProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z" />
    </svg>
  );
}

export function IconPlayerPauseFilled({ className }: TablerIconProps) {
  return (
    <svg {...filledProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M9 4h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h2a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2z" />
      <path d="M17 4h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h2a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2z" />
    </svg>
  );
}

export function IconSwords({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M21 3v5l-11 9l-4 4l-3 -3l4 -4l9 -11l5 0" />
      <path d="M5 13l6 6" />
      <path d="M14.32 17.32l3.68 3.68l3 -3l-3.365 -3.365" />
      <path d="M10 5.5l-2 -2.5h-5v5l3 2.5" />
    </svg>
  );
}

export function IconStarburst({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M12 3l1.837 4.565l4.527 -1.929l-1.929 4.527l4.565 1.837l-4.565 1.837l1.929 4.527l-4.527 -1.929l-1.837 4.565l-1.837 -4.565l-4.527 1.929l1.929 -4.527l-4.565 -1.837l4.565 -1.837l-1.929 -4.527l4.527 1.929l1.837 -4.565" />
    </svg>
  );
}

export function IconSkull({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96l0 2.54a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5" />
      <path d="M10 17v3" />
      <path d="M14 17v3" />
      <path d="M8 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
      <path d="M14 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
    </svg>
  );
}

export function IconRadar2({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
      <path d="M15.51 15.56a5 5 0 1 0 -3.51 1.44" />
      <path d="M18.832 17.86a9 9 0 1 0 -6.832 3.14" />
      <path d="M12 12v9" />
    </svg>
  );
}

export function IconArrowBackUp({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M9 14l-4 -4l4 -4" />
      <path d="M5 10h11a4 4 0 1 1 0 8h-1" />
    </svg>
  );
}

export function IconBolt({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11" />
    </svg>
  );
}

export function IconPlanet({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M18.816 13.58c2.292 2.138 3.546 4 3.092 4.9c-.745 1.46 -5.783 -.259 -11.255 -3.838c-5.47 -3.579 -9.304 -7.664 -8.56 -9.123c.464 -.91 2.926 -.444 5.803 .805" />
      <path d="M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" />
    </svg>
  );
}

export function IconMountain({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0l-6.921 14.612" />
      <path d="M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2" />
    </svg>
  );
}

export function IconBuildingSkyscraper({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M3 21l18 0" />
      <path d="M5 21v-14l8 -4v18" />
      <path d="M19 21v-10l-6 -4" />
      <path d="M9 9l0 .01" />
      <path d="M9 12l0 .01" />
      <path d="M9 15l0 .01" />
      <path d="M9 18l0 .01" />
    </svg>
  );
}

export function IconRipple({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M3 7c3 -2 6 -2 9 0s6 2 9 0" />
      <path d="M3 17c3 -2 6 -2 9 0s6 2 9 0" />
      <path d="M3 12c3 -2 6 -2 9 0s6 2 9 0" />
    </svg>
  );
}

export function IconTrees({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M16 5l3 3l-2 1l4 4l-3 1l4 4h-9" />
      <path d="M15 21l0 -3" />
      <path d="M8 13l-2 -2" />
      <path d="M8 12l2 -2" />
      <path d="M8 21v-13" />
      <path d="M5.824 16a3 3 0 0 1 -2.743 -3.69a3 3 0 0 1 .304 -4.833a3 3 0 0 1 4.615 -3.707a3 3 0 0 1 4.614 3.707a3 3 0 0 1 .305 4.833a3 3 0 0 1 -2.919 3.695h-4l-.176 -.005" />
    </svg>
  );
}

export function IconSatellite({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M3.707 6.293l2.586 -2.586a1 1 0 0 1 1.414 0l5.586 5.586a1 1 0 0 1 0 1.414l-2.586 2.586a1 1 0 0 1 -1.414 0l-5.586 -5.586a1 1 0 0 1 0 -1.414" />
      <path d="M6 10l-3 3l3 3l3 -3" />
      <path d="M10 6l3 -3l3 3l-3 3" />
      <path d="M12 12l1.5 1.5" />
      <path d="M14.5 17a2.5 2.5 0 0 0 2.5 -2.5" />
      <path d="M15 21a6 6 0 0 0 6 -6" />
    </svg>
  );
}

export function IconQuestionMark({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M8 8a3.5 3 0 0 1 3.5 -3h1a3.5 3 0 0 1 3.5 3a3 3 0 0 1 -2 3a3 4 0 0 0 -2 4" />
      <path d="M12 19l0 .01" />
    </svg>
  );
}

export function IconAlertTriangle({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M12 9v4" />
      <path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0" />
      <path d="M12 16h.01" />
    </svg>
  );
}

export function IconInfoCircle({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
      <path d="M12 9h.01" />
      <path d="M11 12h1v4h1" />
    </svg>
  );
}

export function IconCrown({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6" />
    </svg>
  );
}

export function IconSettings({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065" />
      <path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
    </svg>
  );
}

export function IconMedal2({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M9 3h6l3 7l-6 2l-6 -2l3 -7" />
      <path d="M12 12l-3 -9" />
      <path d="M15 11l-3 -8" />
      <path d="M12 19.5l-3 1.5l.5 -3.5l-2 -2l3 -.5l1.5 -3l1.5 3l3 .5l-2 2l.5 3.5l-3 -1.5" />
    </svg>
  );
}

export function IconHourglass({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M6.5 7h11" />
      <path d="M6.5 17h11" />
      <path d="M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1" />
      <path d="M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1" />
    </svg>
  );
}

export function IconPinned({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M9 4v6l-2 4v2h10v-2l-2 -4v-6" />
      <path d="M12 16l0 5" />
      <path d="M8 4l8 0" />
    </svg>
  );
}

export function IconX({ className }: TablerIconProps) {
  return (
    <svg {...baseProps} className={className}>
      <path stroke="none" d="M0 0h24v24H0z" fill="none" />
      <path d="M18 6l-12 12" />
      <path d="M6 6l12 12" />
    </svg>
  );
}
