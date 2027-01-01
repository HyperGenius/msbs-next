# バトルエンジン仕様書

バトルエンジン（`backend/app/engine/`）の仕様の目次です。仕様は話題ごとに `battle-engine/` のファイルに分けています。

| ファイル | 内容 |
|---|---|
| [全体像](battle-engine/overview.md) | 進行方式、AI の 3 階層、ファジィルール、データモデル |
| [判断の間隔](battle-engine/decision-timing.md) | REF で決まる行動とターゲットの判断の間隔、待たずに判断し直す条件 |
| [戦略モード](battle-engine/strategy-mode.md) | 戦略モードごとのルールと、戦況による自動遷移 |
| [移動と間合い](battle-engine/movement.md) | 慣性、ポテンシャルフィールド、交戦距離、ストレイフ |
| [障害物の回り込みとステップ](battle-engine/obstacle-and-step.md) | 障害物の避け方と、ステップでの回避・踏み込み |
| [フィールドと配置](battle-engine/field-and-spawn.md) | フィールドの大きさ、障害物、スポーン、エリア収縮 |
| [索敵と射程](battle-engine/detection.md) | 索敵の確率、障害物による射線の遮断、射程と索敵範囲の値、発砲による露見、索敵範囲の改造 |
| [ミノフスキー濃度と環境タイプ](battle-engine/environment.md) | ミノフスキー濃度、環境タイプ、地形適正 |
| [旋回・膠着・鍔迫り合い](battle-engine/engagement-distance.md) | 側面への旋回、仕切り直し、鍔迫り合い |
| [戦術設定と逃走](battle-engine/tactics.md) | `tactics.range`・`tactics.priority` の効き方、逃走度 |
| [作戦と小隊](battle-engine/mission-and-squad.md) | 作戦目標、ロール、陣形、支援、制圧 |
| [ブーストと格闘](battle-engine/boost-and-melee.md) | ブースト、間合いを詰める突入、格闘の利点とコンボ、武器の持ち替え |
| [距離と角度による補正](battle-engine/accuracy-and-angle.md) | 距離と攻撃の角度による命中率・ダメージ、フランキング、長距離照準 |
| [武器](battle-engine/weapons.md) | クールダウン、狙撃武器、両手持ち |
| [処理時間の対策：グリッド分割](battle-engine/performance-grid.md) | 近傍探索のグリッド（`spatial_grid.py`） |
| [処理時間の対策：ファジィ推論とユニット表現](battle-engine/performance-inference.md) | ファジィ推論のキャッシュと前計算、`BattleUnit` |
| [エンジンのテスト](battle-engine/testing.md) | 乱数に左右されるテストの扱い |

ファジィ推論の入力とルールの詳細は [fuzzy-engine.md](fuzzy-engine.md) にあります。

## 旧章番号との対応

以前は 1 つのファイルに章番号を付けて書いていました。過去の Issue・PR・コミットの章番号は、この表で引いてください。

| 旧章番号 | 移した先 |
|---|---|
| 1 | [概要](battle-engine/overview.md#概要) |
| 2.1 | [1 ステップの流れ](battle-engine/overview.md#1-ステップの流れ) |
| 2.2 | [AI 意思決定の 3 階層](battle-engine/overview.md#ai-意思決定の-3-階層) |
| 2.3 | [移動：ポテンシャルフィールドと慣性モデル](battle-engine/movement.md#移動ポテンシャルフィールドと慣性モデル) |
| 2.4 | [ファジィルールのデータ駆動化](battle-engine/overview.md#ファジィルールのデータ駆動化) |
| 2.5 | [バトルフィールド定義](battle-engine/field-and-spawn.md#バトルフィールド定義) |
| 3 | [データモデル](battle-engine/overview.md#データモデル) |
| 4 | [実行環境](battle-engine/overview.md#実行環境) |
| 5 | 削除。計画がすべて終わったため |
| 6 | 削除。実装で決まったため。6.5（エースの個別調整）だけは #870 に移した |
| 7 | [関連ドキュメント](battle-engine/overview.md#関連ドキュメント) |
| 8 | [戦略モードの種類](battle-engine/strategy-mode.md#戦略モードの種類) |
| 9 | [戦略モードの種類](battle-engine/strategy-mode.md#戦略モードの種類) |
| 10 | [チームの戦略の管理（TeamStrategyController）](battle-engine/strategy-mode.md#チームの戦略の管理teamstrategycontroller) |
| 11 | [戦略モードの自動遷移](battle-engine/strategy-mode.md#戦略モードの自動遷移) |
| 12 | [ファジィルールのホットリロード](battle-engine/strategy-mode.md#ファジィルールのホットリロード) |
| 13 | [武器のクールダウン](battle-engine/weapons.md#武器のクールダウン) |
| 14 | [スポーン領域と障害物の配置](battle-engine/field-and-spawn.md#スポーン領域と障害物の配置) |
| 15 | [確率的索敵](battle-engine/detection.md#確率的索敵) |
| 16 | [フィールドの大きさ](battle-engine/field-and-spawn.md#フィールドの大きさ) |
| 17 | [発見直後の攻撃の抑制（リアクション遅延）](battle-engine/detection.md#発見直後の攻撃の抑制リアクション遅延) |
| 18 | [攻撃中の慣性継続と射撃反動アニメーション](battle-engine/movement.md#攻撃中の慣性継続と射撃反動アニメーション) |
| 19 | [攻撃中の軌道旋回移動（ストレイフ）](battle-engine/movement.md#攻撃中の軌道旋回移動ストレイフ) |
| 20 | [乱数に左右されるテストの書き方](battle-engine/testing.md#乱数に左右されるテストの書き方) |
| 21 | [初期配置での索敵回避とスポーン時の初速](battle-engine/field-and-spawn.md#初期配置での索敵回避とスポーン時の初速) |
| 22 | [索敵・ターゲット選定のグリッド分割](battle-engine/performance-grid.md#索敵ターゲット選定のグリッド分割) |
| 23 | [スポーン位置サンプリングのグリッド分割](battle-engine/performance-grid.md#スポーン位置サンプリングのグリッド分割) |
| 24 | [ポテンシャルフィールド計算のグリッド分割](battle-engine/performance-grid.md#ポテンシャルフィールド計算のグリッド分割) |
| 25 | [高脅威敵の斥力の距離減衰とグリッド分割](battle-engine/performance-grid.md#高脅威敵の斥力の距離減衰とグリッド分割) |
| 26 | [ターゲット選定のファジィ推論コスト削減](battle-engine/performance-inference.md#ターゲット選定のファジィ推論コスト削減) |
| 27 | [エリア収縮](battle-engine/field-and-spawn.md#エリア収縮) |
| 28 | [`test_boost_start_occurs_with_full_field` の xfail 化](battle-engine/testing.md#test_boost_start_occurs_with_full_field-の-xfail-化) |
| 29 | [ミノフスキー濃度](battle-engine/environment.md#ミノフスキー濃度) |
| 30 | [環境タイプの効果と地形適正](battle-engine/environment.md#環境タイプの効果と地形適正) |
| 31 | [側面の敵への旋回と SNIPER の近距離行動](battle-engine/engagement-distance.md#側面の敵への旋回と-sniper-の近距離行動) |
| 32 | [膠着検知と仕切り直し（DISENGAGE）](battle-engine/engagement-distance.md#膠着検知と仕切り直しdisengage) |
| 33 | [鍔迫り合い（正面同士の同時格闘）](battle-engine/engagement-distance.md#鍔迫り合い正面同士の同時格闘) |
| 34 | [戦術設定（tactics.range）とパイロット能力の反映](battle-engine/tactics.md#戦術設定tacticsrangeとパイロット能力の反映) |
| 35 | [逃走度](battle-engine/tactics.md#逃走度) |
| 36 | [作戦目標](battle-engine/mission-and-squad.md#作戦目標) |
| 37 | [ユニットのロールと小隊](battle-engine/mission-and-squad.md#ユニットのロールと小隊) |
| 38 | [小隊の陣形](battle-engine/mission-and-squad.md#小隊の陣形) |
| 39 | [支援ターゲット選択 SUPPORT / PROTECT](battle-engine/mission-and-squad.md#支援ターゲット選択-support--protect) |
| 40 | [射撃の制圧](battle-engine/mission-and-squad.md#射撃の制圧) |
| 41 | [障害物の回り込み](battle-engine/obstacle-and-step.md#障害物の回り込み) |
| 42 | [ステップ](battle-engine/obstacle-and-step.md#ステップ) |
| 43 | [バトルロイヤルの配置形式](battle-engine/field-and-spawn.md#バトルロイヤルの配置形式) |
| 44 | [ファジィ推論のルールの前計算](battle-engine/performance-inference.md#ファジィ推論のルールの前計算) |
| 45 | [射撃武器の射程と索敵範囲](battle-engine/detection.md#射撃武器の射程と索敵範囲) |
| 46 | [ターゲット優先度（tactics.priority）の反映](battle-engine/tactics.md#ターゲット優先度tacticspriorityの反映) |
| 47 | [戦闘中のユニット表現の軽量化](battle-engine/performance-inference.md#戦闘中のユニット表現の軽量化) |
| 48 | [狙撃武器と両手持ち](battle-engine/weapons.md#狙撃武器と両手持ち) |
| 49 | [発砲による露見](battle-engine/detection.md#発砲による露見) |
