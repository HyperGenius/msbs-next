/* frontend/src/components/silhouette/Silhouette.tsx */

"use client";

import { useEffect, useState } from "react";
import { resolveMasterId } from "@/components/BattleViewer/models";
import type { SilhouetteUnit, SilhouetteWeapon } from "./renderSilhouette";
import { getSuitArt } from "./suitArt";

type Renderer = typeof import("./renderSilhouette");

let loadedRenderer: Renderer | null = null;

/** 絵を描く処理を遅れて読み込む。three.js が大きく、画面の最初の表示を遅くするため。 */
function useSilhouetteRenderer(): Renderer | null {
  const [renderer, setRenderer] = useState(loadedRenderer);
  useEffect(() => {
    if (renderer) return;
    let isActive = true;
    import("./renderSilhouette").then(
      (loaded) => {
        loadedRenderer = loaded;
        if (isActive) setRenderer(loaded);
      },
      (error) => console.warn("シルエットを読み込めません", error),
    );
    return () => {
      isActive = false;
    };
  }, [renderer]);
  return renderer;
}

/** WebGL が使えないときは絵だけを省く。周りの操作は止めない。 */
function tryRender(render: () => string): string | null {
  try {
    return render();
  } catch (error) {
    console.warn("シルエットを描けません", error);
    return null;
  }
}

/** 絵が無い間も、同じ大きさの場所を取っておく。 */
function SilhouetteFrame({ src, label, className }: { src: string | null; label: string; className: string }) {
  return (
    <div data-silhouette className={`min-w-0 ${className}`}>
      {src && (
        // ほとんどが data URL なので、next/image の最適化は効かない
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`${label}のシルエット`} className="h-full w-full object-contain" />
      )}
    </div>
  );
}

/** 機体の絵。登録した画像が無ければ、装備中の武器と標準の盾を付けて描く。大きさは className で決める。 */
export function MobileSuitSilhouette({ className, ...unit }: SilhouetteUnit & { className: string }) {
  const renderer = useSilhouetteRenderer();
  const masterId = resolveMasterId({ name: unit.name, master_mobile_suit_id: unit.masterMobileSuitId });
  const image = getSuitArt(masterId).image;
  const src = image?.src ?? (renderer && tryRender(() => renderer.renderMobileSuitSilhouette(unit)));
  return <SilhouetteFrame src={src} label={unit.name} className={className} />;
}

/** 武器だけのシルエット。大きさは className で決める。 */
export function WeaponSilhouette({ weapon, className }: { weapon: SilhouetteWeapon; className: string }) {
  const renderer = useSilhouetteRenderer();
  const src = renderer && tryRender(() => renderer.renderWeaponSilhouette(weapon));
  return <SilhouetteFrame src={src} label={weapon.name} className={className} />;
}
