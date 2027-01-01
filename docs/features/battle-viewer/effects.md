# 攻撃エフェクトと通信

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

## 攻撃エフェクト（ヒット演出）

導入: Issue #531

### 概要

「誰 → 誰」は射線と発射側の武器名で、「何が起きたか」は着弾地点のフラッシュと数字で伝える。
情報を発生地点ごとに分け、次の順に再生する（見た目・タイミングの基準はモックアップ `msbs_hit_effect_final_mockup.html`）。

```
射線（発射側 → 被弾側） → 発射側の武器名 → 着弾フラッシュ → 上昇する数字 → HP バーのチップ → HUD ログ
```

以前の `AttackLine`（止まって表示される線）・`ProjectileMesh`（800ms で飛ぶ弾）・`HitEffectMesh`（パーティクル）・
`BattleEventDisplay`（ユニット上方に武器名とテキストをまとめて表示）は、この方式に置き換えて削除した。

---

### 1. データフロー

```
timestampLogs（現在タイムスタンプのログ）
  └─ useBattleEvents → computeAttackEvents()
       ATTACK / MISS / MELEE_COMBO 1 件 → AttackEvent 1 件
       （発射側 ID・被弾側 ID・武器名・射線種別・結果・ダメージ）
BattleScene
  └─ useAttackEffectQueue（currentTimestamp が変わった時だけスポーン）
       spawnAttackEffects() → tracers / labels / impacts
       ├─ TracerMesh    … 射線
       ├─ WeaponLabel   … 発射側の武器名
       └─ ImpactMarker  … 着弾フラッシュ + ダメージ数字
BattleOverlay
  ├─ HpBar           … チップ表現
  └─ useHudAttackLog … 左下の HUD ログ行
```

- `AttackEvent.impact` は `hit` / `critical` / `combo` / `miss` の 4 種。
  Critical は `is_crit` または message の「クリティカルヒット」で判定する。
- 射線種別（`BEAM` / `BULLET`）は、武器 ID から引いた `Weapon.type === "BEAM"` を優先し、
  引けない場合は武器名（「ビーム」「beam」「mega particle」）で判定する。
- 射線・演出の位置は `getBattleSnapshot()` の現在位置（`playerState.pos` / 各敵の `state.pos`）を使う。
  未索敵の敵が発射側の場合は射線と武器名を出さず、被弾側の着弾演出だけを出す。
- 演出はタイムスタンプをまたいで保持するキュー（`useAttackEffectQueue`）で管理する。
  表示期間を過ぎた演出は、タイムスタンプが変わるたびに（攻撃が無い時刻でも）取り除く（上限: 射線 20 / 武器名 8 / 着弾 15）。

---

### 2. 射線（`TracerMesh`）

| 種別 | 描き方 | 時間 | 着弾演出の開始 |
|---|---|---|---|
| ビーム | 発射側から直線が伸び（約 60ms）、フェードで消える | 220ms | 150ms 後 |
| 実弾 | 長さ 2（Three.js 座標）の弾体が飛ぶ | 距離 ÷ 1.6m/ms（120〜350ms） | 弾体の到着時 |
| MISS | 目標の横上方（横 30m・上 20m）へ外し、1.2 倍先まで伸ばす | 同上 | 同上（数字のみ） |

- 始点は、手に持つ武器の銃口（格闘武器は刃先）。背中の武器、武器が分からない攻撃、銃口が相手を追い越す至近距離では、胴から出す。
- 線は drei の `Line`（Line2）で描く。線幅はピクセル単位。
- 緑のグリッドに埋もれないよう、線を重ねて描く。下から暗い縁取り（黒・不透明度 0.75）、射線の色の本体の順。
  ビームは最上段に白い芯を足す（ビーム 8px / 3.5px / 1.2px、実弾 7px / 3px）。
- `depthTest={false}` と `renderOrder` で、グリッドや障害物より手前に描く。
- 格闘コンボ（`MELEE_COMBO`）は直前の格闘 `ATTACK` と同じ射線上で起きるため、射線と武器名を重ねて出さない。
  数字は同じ組の `ATTACK` の着弾から 200ms 遅らせて出す。
- 時間の定数は `useAttackEffectQueue.ts` の `EFFECT_TIMING` にまとめている。

### 3. 武器名（`WeaponLabel`）

- 発射側の上に 再生の三角のアイコンと武器名（例: ビームライフル） を発射の瞬間から 900ms 表示し、フェードで消す（左端の帯は射線の色）。
- 被弾側には武器名を出さない。
- 同じ発射側・同じ武器の連射はラベルを積まずに出し直す。別の武器が同時に出る場合は 24px ずつ上に積む。

### 4. 着弾フラッシュとダメージ数字（`ImpactMarker`）

- **フラッシュ:** 被弾側の位置に白い芯と黄色のリングを出す（通常 160ms / Critical 240ms でリングが大きい）。MISS はフラッシュ無し。
- **数字:** 被弾側の中心から右上（右 22px・上 18px）にスポーンし、850ms かけて 20px 上昇しながらフェードする（ease-out）。
  バウンス・スケールのポップ・`💥` 絵文字は使わない。黒の 1px 縁取り（`text-shadow`）で緑のグリッドに埋もれないようにする。
- **タイミング:** フラッシュと数字は射線が届いた時刻に始まる（CSS の `animation-delay`）。
- **連続ヒット:** 表示期間が重なる同じ被弾側の数字は、空いている一番下の段（24px 刻み）に積む（押し上げ方式。合算はしない）。
- **表記:**

| 結果 | 数字 | 補足ラベル | サイズ |
|---|---|---|---|
| 通常命中 | `-150` | なし | 16px |
| Critical | `-350` | `CRITICAL` | 22px |
| 格闘コンボ | `-750` | `NHIT COMBO` | 22px |
| RESIST | `-120` | `RESIST 30%`（緑） | 16px |
| MISS | `MISS` | なし | 16px |

- Critical は攻撃側に `CRITICAL HIT!!` を出さず、被弾側の数字（サイズ・補足ラベル）と大きいフラッシュで表現する。
  被弾した機体メッシュのフラッシュ（`MobileSuitMesh` の `isFlashing`）は従来どおり。
- RESIST の判定文字列（「対ビーム装甲により」「対実弾装甲により」）は現行バックエンドの文言と一致しないため、
  本番ではまだ発火しない（Issue #529 で対応予定）。
- CSS のキーフレーム（`bv-weapon-label` / `bv-number-rise` / `bv-number-fade` / `bv-flash-ring` / `bv-flash-core`）は
  `frontend/src/app/globals.css` に定義している。フラッシュのキーフレームは 0% を透明にしており、
  `animation-delay` 中（着弾前）に `fill-mode: both` で見えてしまうのを防いでいる。

### 5. 配色

| 用途 | 色 |
|---|---|
| 与ダメージ（自機以外が被弾） | `#ffd84a` |
| 被ダメージ（自機が被弾） | `#ff5a4e` |
| MISS | `#9aa0a6` |
| 射線・武器名の帯（ビーム） | `#6fe6ff` |
| 射線・武器名の帯（実弾） | `#ffb36b` |
| フラッシュ（芯 / リング） | `#ffffff` / `#ffd84a` |
| RESIST の補足ラベル | `#4caf50`（既存） |

定数は `BattleViewer/utils/index.ts` の `HIT_EFFECT_COLORS`。`frontend/CLAUDE.md` の配色パレットにも追記している。

### 6. HP バーのチップ表現（`HpBar`）

- 本体の帯は 150ms で新しい幅に縮む。その下の白い帯（チップ）は 400ms 待ってから 500ms かけて縮むため、
  減った量が一瞬白く残る。
- 連続ヒット中は幅が変わるたびに待ち時間がやり直されるため、合計の減少量が残ってから縮む。
- シークで時刻を戻して HP が増えた場合は、本体・チップともにトランジション無しで幅を合わせる。
  前回の HP は `useRef` で持ち、`useLayoutEffect` で描画前に `style.transition` を書き換える
  （ブラウザは変更後の `transition` で幅のトランジションを判定するため）。
- 以前の `animate-pulse` による点滅は削除した（`HpBar` は `timestampLogs` 等を受け取らなくなった）。

### 7. HUD ログ行（`BattleOverlay` / `useHudAttackLog`）

- 左下に `ガンダム → ザクII (NPC)  ビームライフル  -150` の形式で、直近 5 行（`HUD_LOG_LINES`）を出す。
  結果は `-150` / `-350 CRITICAL` / `-750 (2HIT COMBO)` / `MISS`。
- 色は被ダメージ `#ff5a4e`、MISS `#9aa0a6`、それ以外は HUD 本文と同じグレー。最新行以外は半透明にする。
- 自機と索敵済みの敵が絡むログだけを出す（未索敵の敵の名前を出さない）。
- 全ログから攻撃ログ（`ATTACK` / `MELEE_COMBO` でダメージ > 0、または `MISS`）を 1 回だけ抜き出し、
  再生中は二分探索で現在時刻以前の末尾を探す。
- 行の選び方（`selectHudLogLines()`、Issue #646）: 末尾から過去へ向かって、名前の分かる行を集める。
  5 件たまるか、リプレイ時刻で 3 秒（`HUD_LOG_MAX_AGE_SECONDS`）以上前のログに着いたら止める。
  - 3 秒の間はフェードさせない。3 秒経った行は消え、攻撃が止むと HUD ログは空になる（枠も消える）。
  - リプレイ時刻で数えるので、一時停止中は行が消えない。シークしても表示が合う。
  - 名前の分からない行は件数に数えない。以前は直近 12 件（`limit * 4`）を取ってから名前で絞っていたため、
    未索敵の機体同士の交戦が多い戦闘（部屋の定員は初期値で 50 機）で、名前の分からないログ 12 件に表示中の行が
    押し出されて一瞬で消えていた（17.8 秒に出た行が 18.0 秒に消えた）。
  - 計測（engagement_bench の 6 シナリオ × 6 戦）: 1 対 1 のイベント頻度は毎秒 1.4〜1.6 件で、
    直近 3 秒に入る件数は中央値 5〜6 件。行の表示時間の中央値は 1.7 秒から 2.8 秒に延びた。
- `formatBattleLog()`（`utils/logFormatter.ts`）との共通化は見送った。`formatBattleLog()` は backend の
  message 文字列を加工する関数で、HUD ログは `actor_id` / `target_id` / `weapon_name` / `damage` から組み立てるため。

---

## NPC の通信

導入: Issue #759

### 概要

自機に関わる NPC のセリフを、右上の戦域ラベルの下の通信欄に出す。どの機体が話したかは、通信エフェクトで示す。

| 出すセリフ | 条件 |
|---|---|
| 自機を攻撃した敵、自機の攻撃を受けた敵 | 索敵済みの敵だけ。友軍と、ほかの機体どうしのセリフは出さない |
| 自機が撃破した敵 | 撃破した機体は `findDestroyer()`（`useBattleChapters.ts`）で推定する |

### 表示のルール（`hooks/useBattleChatter.ts`）

* 出しておく時間は 2.5秒（ゲーム内）。再生位置から毎回計算するので、シークや高速再生をしても残らない
* 同時に最大2件。同じ機体が続けて話したら新しいセリフに置き換える
* 3件以上あるときは、自機が撃破した敵のセリフを優先し、残りは新しい順に選ぶ
* 話し手は `chatter_actor_id`。記録の無い古いログでは、自機がセリフを言わないことを使い、自機の相手を話し手にする
* `MELEE_COMBO` の行は、直前の `ATTACK` と同じセリフを持つので使わない

### 通信欄（`ui/CommPanel.tsx`）

* 名前は「機体名（パイロット名）」。機体名の末尾の「 (NPC)」は外す
* 幅はビューアの半分まで。名前は1行で、長いときは機体名を先に省略する。セリフは2行までで、続きは「…」になる

### 通信エフェクト（`ui/CommEffect.tsx` / `scene/ScreenPositionReporter.tsx`）

* 最新のセリフの機体だけに、広がるリングを出す。最初の 0.6秒（ゲーム内）は、機体から通信欄へ破線も出す
* 機体が画面の外にあるときは、リングも破線も出さない
* `ScreenPositionReporter` が機体の画面上の位置を毎フレーム計算し、SVG を直接動かす（カメラは React の再描画なしに動くため）
* OS で視差効果を減らす設定にしていると、リングは広がらず止まったまま出る

テストは `frontend/tests/unit/battleChatter.test.ts`、画面は `frontend/tests/shots/battle-viewer.shots.ts`（「名前とセリフが長い」を含む）。
