/* frontend/src/data/operators.ts */
import { Operator } from "@/types/operator";

/** 全員共通のオペレーター。丁寧に話し、断定せずに提案する。負けたときも責めない */
export const MINA_CRAWFORD: Operator = {
  id: "mina_crawford",
  name: "ミナ・クロフォード",
  role: "オペレーター",
  icon: {
    viewBox: "0 0 64 64",
    paths: [
      { d: "M20 26c0-9 5-14 12-14s12 5 12 14v4c0 8-5 14-12 14s-12-6-12-14z" },
      { d: "M8 62c2-10 11-14 24-14s22 4 24 14" },
      { d: "M16 29v-3a16 17 0 0 1 32 0v3" },
      { d: "M15 26h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z", filled: true },
      { d: "M47 26h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z", filled: true },
      { d: "M16 37c1 5 5 7 11 7" },
    ],
  },
  lines: {
    SUMMARY_WIN: "勝利おめでとうございます。{kills}機撃墜、見事でした。",
    SUMMARY_WIN_NO_KILLS: "勝利おめでとうございます。無事に任務を終えられて何よりです。",
    SUMMARY_LOSE: "お疲れさまでした。厳しい戦況の中、{kills}機撃墜は確かな戦果です。",
    SUMMARY_LOSE_NO_KILLS: "お疲れさまでした。厳しい戦いでしたね。次の出撃に備えましょう。",
    SUMMARY_DRAW: "お疲れさまでした。互角の戦いでしたね。",
    ENDING_SURVIVED: "戦闘終了です。無事の生還、何よりです。",
    ENDING_WITHDRAWN: "機体の反応が途絶えました。戦線を離脱してください。必ず回収します。",
    ENDING_SUCCESS: "作戦成功です。友軍の離脱を確認しました。お見事です。",
    ENDING_SUCCESS_DESTROYED:
      "友軍は無事に離脱しました。あなたが稼いだ時間のおかげです。すぐに回収へ向かいます。",
    ENDING_FAILURE: "作戦終了です。友軍の離脱は叶いませんでした。まずは帰還してください。",
    ENDING_FAILURE_DESTROYED: "作戦は失敗です。今はご自身の無事を優先してください。すぐに回収へ向かいます。",
    DEBRIEFING_OPENING: "お疲れさまでした。次の出撃に向けて、気づいた点をお伝えします。",
    DEBRIEFING_NO_FINDINGS: "お疲れさまでした。今回のビルドに、気になる点は見当たりません。次の出撃も、この構成でよさそうです。",
    RANGE_TOO_FAR:
      "{weapon}の間合いが、最適距離より{distance_m}mほど遠めでした。交戦距離の設定か、射程の長い武器を試してみませんか。",
    RANGE_TOO_CLOSE:
      "{weapon}の間合いが、最適距離より{distance_m}mほど近めでした。交戦距離の設定か、近い間合いに合う武器を試してみませんか。",
    RANGE_STRENGTH: "{weapon}の間合いを、うまく保てていました。この距離の取り方は続けてよさそうです。",
    EN_SHORTAGE:
      "EN 切れで手が止まる場面がありました。EN 消費の軽い武器や、EN に余裕のある機体も試す価値がありそうです。",
    OUT_OF_AMMO: "弾切れで撃てない場面がありました。弾数に余裕のある武器も考えてみませんか。",
    WEAPON_SWITCH:
      "武装の持ち替え中に、攻撃の機会を逃す場面がありました。武装持ち替えの設定を控えめにするのも一つの手です。",
    DAMAGE_TYPE_IMPROVEMENT: "受けたダメージの多くが{damage_type}でした。{damage_type}への耐性が高い機体も試してみませんか。",
    DAMAGE_TYPE_STRENGTH: "{damage_type}への耐性が効いています。この機体選びは続けてよさそうです。",
    TERRAIN_IMPROVEMENT:
      "この戦場では、機体が動きにくそうに見えました。地形適性の高い機体なら、もっと楽に立ち回れるかもしれません。",
    RANGED_PENALTY: "この戦場では、射撃が当たりにくくなっていました。格闘寄りのビルドも試す価値がありそうです。",
    TERRAIN_AND_RANGED_PENALTY:
      "この戦場では動きにくく、射撃も当たりにくい状態でした。地形適性の高い機体や、格闘寄りのビルドを試してみませんか。",
    TERRAIN_STRENGTH: "この戦場と機体の相性は抜群です。同じ戦場なら、続けて任せてよさそうです。",
    SORTIE_THEATER_HINT: "{hint}と見ています。",
    SORTIE_BATTLE_ROYALE: "最後まで生き残り、敵を撃破してください。",
    SORTIE_RETREAT_SUPPORT:
      "友軍の撤退を支援する作戦です。{ally_count}機のうち{required}機以上を、撤退ポイントまで逃がしてください。",
    SORTIE_ANNIHILATION: "敵部隊をすべて撃破する作戦です。",
    SORTIE_READY: "{suit} の出撃準備、完了しました。",
    SORTIE_READY_MISSION: "{suit} の出撃準備、完了しました。作戦は『{mission}』です。",
    SORTIE_LOW_TERRAIN: "ただ、{environment}への適正は {terrain_grade} です。機体を替えるなら、今のうちに。",
    SORTIE_PROCESSING: "ただいま、バトルの結果をまとめています。もう少しお待ちください。",
    SORTIE_CHECKING: "出撃の状況を確認しています。少々お待ちください。",
    SORTIE_NO_SUIT: "出撃できる機体がありません。まずはショップで、機体を手に入れましょう。",
    SORTIE_SUITS_UNAVAILABLE: "機体の情報を受け取れませんでした。通信の状態を確かめて、もう一度お試しください。",
    SORTIE_SIGNED_OUT: "出撃するには、ログインが必要です。",
  },
};
