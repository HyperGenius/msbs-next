# 位置と状態の計算

[BattleViewer 仕様書の目次](../battle-viewer-feature.md)

`getBattleSnapshot()`（`frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts`）が、ログから、指定した時刻の機体の状態（位置・HP・EN・弾薬・向き・ターゲットなど）を計算する。返す項目は、同じファイルの `UnitSnapshot` を参照。

## 開始時の位置

自機と敵の最初の位置は、`player_info`・`enemies_info` の `position` を使う。最初の `position_snapshot` を持つログまでは、この位置に表示する。

- シミュレーションは機体の `position` を直接書き換えるので、終わった時点では最終位置になっている。`backend/main.py` は、開始時の位置を `_snapshot_spawn_positions()` で控え、レスポンスを作る前に `_restore_spawn_positions()` で戻す。戻さないと、再生前の機体がフィールドの外に表示される（Issue #478）
- 一度も行動せずに終わった機体はログを持たない。この場合は、最後まで開始時の位置に表示する
- `current_hp` などの位置以外の項目は、終わった時点の値のまま返す

---

## 位置の補間と外挿

ログとログの間は、`位置 = 直近の position_snapshot + velocity_snapshot × dt` で進める。照準線・射線・LOS の線も、この位置を使う。

| 制限 | 内容 |
|---|---|
| `MAX_VELOCITY_EXTRAPOLATION_SECONDS`（1.0 秒） | `dt` がこれを超えたら進めず、直近の `position_snapshot` に留める。止まった機体はログが途切れるので、上限が無いと古い速度のまま実際の位置から離れ、線が無関係な方向を指す（Issue #421） |
| `STEP` の `duration_sec` | ステップ中は、終わる時刻より先まで進めない。速いので、着地点を通り過ぎるため |
| `DESTROYED` | 速度を捨てる。撃破のログは速度を持たず、直前の速度で動き続けてしまうため |

照準線（`TargetLine`）は、自機とターゲットの両方が生きているときだけ出す。線を描く処理を足すときも、この制限を崩さない。

向きは、前後のログの `heading` の間を最短の回転で補間する。`heading` の無い古いログでは、移動方向を使う。

---

## 使った武器の特定

ATTACK ログの弾薬と EN の消費は、`weapon_id` で `weapons` から引いた武器で計算する。`weapon_id` が無い古いログと、一致する武器が無いときは、先頭の武器を使ったとみなす。
EN をログごとに引くのは、`details.en` の無い古いログだけ（[EN ゲージ](feedback.md#en-ゲージ)）。

---

## 差分更新キャッシュ

導入: Issue #465

再生中は 0.1 秒ごとに、全機の状態を「現在」と「1 ステップ前」の 2 回計算する。毎回ログを先頭から読むと、バトルの後半ほど、敵が多いほど遅くなる。
そこで `SnapshotCache` に、どこまで読んだか（`nextIndex`）とその時点の状態を持ち、続きだけを読む。

- 時刻が戻ったとき（シーク）と、`logs` の参照が変わったとき（別のバトル、ログの追加読み込み）は、先頭から読み直す
- `BattleViewer` は `useRef` でキャッシュを 1 つ持つ。`logs` が変わったら作り直し、前のバトルの分を残さない
- 「1 ステップ前」は `` `${id}:prev` `` という別のキーにする。同じキーだと、時刻が行き来して毎回読み直しになる
- `cache` を渡さなければ、毎回先頭から計算する
- クールダウンの判定に使う直近の攻撃の時刻も、この走査で記録する。後ろから探すと、未来のログを拾ってしまう

テストは `frontend/tests/unit/battleSnapshot.test.ts`。

---

## 計算の共有とメモ化

再生中は 0.1 秒ごとに描画し直すので、`BattleViewer/index.tsx` で一度だけ計算し、子へ渡す。

- 自機・敵の状態、索敵済みの敵は、使う値だけを依存配列に入れて `useMemo` にする。時刻が変わらない再描画では計算しない（Issue #466）
- 現在の時刻のログ（`timestampLogs`）も、ここで一度だけ絞り込む。`useBattleEvents` などで同じ絞り込みを繰り返さない（Issue #467）
