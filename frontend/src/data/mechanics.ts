/* frontend/src/data/mechanics.ts */
import type { Mechanic } from "@/types/mechanic";

/** 格納庫を仕切る整備長。ぶっきらぼうに短く話すが、パイロットを気にかけている */
export const GASTON_BECK: Mechanic = {
  id: "gaston_beck",
  name: "ガストン・ベック",
  role: "整備長",
  portrait: { src: "/characters/chief-mechanic.svg", width: 352, height: 400 },
  lines: {
    HANGAR_CHECKING: "いま格納庫を確かめてる。少し待ってくれ。",
    HANGAR_UNAVAILABLE: "機体の情報が届いてない。通信の状態を確かめて、もう一度試してくれ。",
    HANGAR_NO_SUIT: "格納庫は空っぽだ。まずはショップで、機体を手に入れてこい。",
    HANGAR_ENTERED: "{suit} は出撃登録済みだ。このあとの整備は、登録し直すまで反映されないぞ。",
    HANGAR_EMPTY_SLOT: "{suit} の{slot}が空いてるぞ。武器を積んでいけ。",
    HANGAR_READY: "{suit} の整備は万全だ。いつでも出せるぞ。",
    ARSENAL_DEFAULT: "武器庫だ。改造も載せ替えも、ここで引き受ける。",
    ARSENAL_EMPTY: "武器庫は空だ。ショップで仕入れてこい。",
    ARSENAL_UNUSED: "使ってない武器が{count}個あるぞ。載せる機体を決めてやれ。",
    ARSENAL_ALL_EQUIPPED: "武器は全部、機体に載ってる。改造なら任せろ。",
  },
};
