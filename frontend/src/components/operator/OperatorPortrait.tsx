/* frontend/src/components/operator/OperatorPortrait.tsx */

import Image from "next/image";
import type { Operator } from "@/types/operator";

/** オペレーターの上半身の絵。定義に絵が無ければ、仮の絵を出す */
export default function OperatorPortrait({ operator, className = "" }: { operator: Operator; className?: string }) {
  if (!operator.portrait) return <PlaceholderPortrait className={className} />;
  const { src, width, height } = operator.portrait;
  return (
    <Image src={src} width={width} height={height} alt="" priority className={`object-contain object-bottom ${className}`} />
  );
}

/** 本番の絵ができるまでの仮の絵 */
function PlaceholderPortrait({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 88 100"
      preserveAspectRatio="xMidYMax meet"
      stroke="#67e8f9"
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path fill="#0e3640" d="M2 100c2-19 14-25 29-29l5-7V52h16v12l5 7c15 4 27 10 29 29z" />
      <path fill="#17505c" d="M36 52h16v12l-8 8l-8-8z" />
      <path fill="#124350" d="M24 40c-3-22 6-32 20-32s23 10 20 32c-1 9-3 15-7 20c1-6 1-12 0-18H31c-1 6-1 12 0 18c-4-5-6-11-7-20z" />
      <path fill="#1c5f6d" d="M29 36c6-1 11-4 14-9c4 5 9 8 16 9v5c0 10-7 18-15 18s-15-8-15-18z" />
      <path fill="none" d="M23 37c-2-22 8-32 21-32s23 10 21 32M25 46c1 8 7 11 14 11" />
      <path fill="#0b1f24" d="M20 35h5v12h-5zM63 35h5v12h-5z" />
      <path fill="none" d="M31 71l13 12l13-12M44 83v17" />
    </svg>
  );
}
