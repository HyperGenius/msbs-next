/* frontend/src/components/scene/SceneBackdrop.tsx */

import { createElement } from "react";
import { resolveBackdrop, type BackdropImage } from "./backdrops";

/** 場所に合う背景を、親の大きさいっぱいに描く */
export default function SceneBackdrop({ placeIds }: { placeIds: readonly (string | null | undefined)[] }) {
  const backdrop = resolveBackdrop(placeIds);
  return "pc" in backdrop ? <ImageBackdrop image={backdrop} /> : createElement(backdrop);
}

function ImageBackdrop({ image: { pc, phone } }: { image: BackdropImage }) {
  return (
    <>
      <picture>
        {phone && <source media="(max-width: 767px)" srcSet={phone.src} width={phone.width} height={phone.height} />}
        {/* 機体と人物は画面の下端から積むので、床がずれないよう下端に合わせる */}
        <img
          src={pc.src}
          width={pc.width}
          height={pc.height}
          alt=""
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-bottom"
        />
      </picture>
      {/* どの画像でも文字が読めるよう、上下を暗くする */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#050505c0,#05050500_32%,#05050500_50%,#050505d0)]" />
    </>
  );
}
