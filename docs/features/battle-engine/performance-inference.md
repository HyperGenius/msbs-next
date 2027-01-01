# 処理時間の対策：ファジィ推論とユニット表現

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

## ターゲット選定のファジィ推論コスト削減

導入: Issue #454

### 概要

[索敵・ターゲット選定のグリッド分割](performance-grid.md#索敵ターゲット選定のグリッド分割)（Issue #446）〜[高脅威敵の斥力の距離減衰とグリッド分割](performance-grid.md#高脅威敵の斥力の距離減衰とグリッド分割)（Issue #453）の一連の対応で候補列挙（索敵・ターゲット選定・
ポテンシャルフィールド計算）のO(N²)構造は解消したが、`room_size=50/100` 規模で
`cProfile` により再計測したところ、依然として `BattleSimulator.step()` の80〜90%を
`FuzzyEngine` の推論処理（`infer_with_debug()` / `_centroid_for_variable()` を含む重心デファジィフィケーション）が占めていた。
そこで、推論の回数と 1 回の重さの両方を減らした。

原因は2つある:

1. `_select_target_fuzzy()`（`targeting.py`）が1ユニット・1ステップあたり最大3回
   呼ばれる（`ai_decision.py` から2回、`action_handler.py` から1回）。呼び出しの間で
   実際に状態が変わるかを調査せず毎回フルにファジィ推論をやり直していた
2. 索敵済み候補1件ごとに `FuzzyEngine.infer_with_debug()`（重心デファジフィケーション、
   200点の数値積分）を実行しており、候補数が増えるほどコストが積み上がる

### `_select_target_fuzzy()` の呼び出し元調査と結論

`_select_target_fuzzy()` は、1 ステップに 1 ユニットで最大 3 回呼ばれる。

| 呼び出し | 処理 | 前の呼び出しからの変化 |
|---|---|---|
| 1 | `_ai_decision_phase()`。対目標角の計算 | 最初の呼び出し |
| 2 | `_update_body_heading()`。胴体の向き | 先に行動したユニットの攻撃と移動が入りうる |
| 3 | `_action_phase()`。攻撃と移動の対象 | 同上 |

先に行動したユニットが、選んだ敵を撃破していることがある。そのため、結果を使い回しつつ、撃破されていたら選び直す。

### 実装: ステップ内キャッシュ + 撃破時の即時無効化

> 注: Issue #806 で、[判断の間隔](decision-timing.md)の間は前回のターゲットをこのキャッシュへ引き継ぐようにした。

`TargetingMixin._select_target_fuzzy()` をキャッシュ付きの薄いラッパーにし、実処理は
`_select_target_fuzzy_uncached()` に切り出した（`app/engine/targeting.py`）。

```python
def _select_target_fuzzy(self, actor):
    unit_id = str(actor.id)
    cached = self._fuzzy_target_cache.get(unit_id)
    if cached is not None:
        cached_step, cached_target = cached
        if cached_step == self._step_count and (
            cached_target is None or cached_target.current_hp > 0
        ):
            return cached_target
    target = self._select_target_fuzzy_uncached(actor)
    self._fuzzy_target_cache[unit_id] = (self._step_count, target)
    return target
```

- キャッシュキーは `unit_id`、値は `(計算時点の _step_count, 選択結果)`。ステップが
  進めば `_step_count` が変わるため、明示的なキャッシュクリアは不要（`_movement_grid`
  のような毎ステップリセットは行っていない）
- キャッシュ対象のターゲットが撃破されていた場合（`current_hp <= 0`）は、上記[_select_target_fuzzy() の呼び出し元調査と結論](#_select_target_fuzzy-の呼び出し元調査と結論)の
  リスクに対応するため無条件で再計算する。これにより「フェーズ5で先行ユニットに
  倒された相手をキャッシュ経由で攻撃対象にし続ける」誤りを防ぐ
- 位置変化（フェーズ5内の移動）による候補スコアの微小な差異はキャッシュ後も残り得るが、
  [実測](#ゲームバランスへの影響sim_benchbenchrunner-実測)で勝敗・撃墜数分布への有意な影響がないことを確認した

`_select_target_fuzzy()` は呼び出しのたびに `_log_target_selection()` でログを記録する
実装だったため、キャッシュヒット時はログを追加しない（毎ステップ最大1回のログになる）。
既存テスト `test_select_target_fuzzy_logs_fuzzy_scores_in_target_selection` は
`len(target_logs) >= 1` という緩い条件で検証しており、この変更と両立する。

### `FuzzyEngine` の重心デファジフィケーションを numpy でベクトル化

> 注: Issue #733 で `_centroid_for_variable()` を `_CentroidDefuzzifier` に置き換えた。計算式は同じ。[ファジィ推論のルールの前計算](#ファジィ推論のルールの前計算)を参照。

`_centroid_for_variable()` は「200点のサンプル点 × 発火中の集合数」を Python の
ネストしたループで評価しており（`_clip_and_combine()` が各サンプル点ごとに毎回
呼ばれ、その中でさらに集合ごとに `MembershipFunction.evaluate()` を呼ぶ）、この
Python レベルのループそのものがホットパスだった。`MembershipFunction` に配列版の
`evaluate_array()`（`TriangleMF`/`TrapezoidMF` で numpy の `np.where` を使い実装）を
追加し、`_centroid_for_variable()` を次のようにベクトル化した:

```python
xs = x_min + (np.arange(_DEFUZZ_RESOLUTION) + 0.5) * step
mu_combined = np.zeros(_DEFUZZ_RESOLUTION)
for set_name, activation in set_activations.items():
    if activation <= 0.0 or set_name not in mf_sets:
        continue
    mu_clipped = np.minimum(mf_sets[set_name].evaluate_array(xs), activation)
    np.maximum(mu_combined, mu_clipped, out=mu_combined)
area_sum = float(mu_combined.sum())
weighted_sum = float(np.dot(xs, mu_combined))
```

Python ループが「200点 × 発火集合数」から「発火集合数」（サンプル点はnumpy配列演算に
まとめて処理）に減り、数式自体は変更していないため出力値は変わらない（`infer()`/
`infer_with_debug()` の既存テストはすべて相対比較・型検証で、厳密な数値一致を
要求しておらずすべてパスする）。

`infer()` と `infer_with_debug()` は元々 `_fuzzify()`/`_evaluate_rules()`/
`_defuzzify_centroid()` という同一の内部処理を呼んでおり、両者の差は返り値に
`fuzzified`/`activations` の参照を含めるかどうかだけ（新たなコピーは発生しない）
だったため、「デバッグ情報の取得を分離する」こと自体による追加の高速化効果はない
と判断した（`infer()` を候補ループで使い `infer_with_debug()` を勝者だけに使う
実装にすると、勝者について推論を2回実行することになりむしろ悪化する）。実際の
コストは重心デファジフィケーションのアルゴリズム自体にあったため、
そちらのベクトル化を対応の中心とした。

### パフォーマンスへの影響（`sim_scale_bench.py` 実測）

`sim_scale_bench.py --sizes 8,50,100 --steps 50` の結果（[高脅威敵の斥力の距離減衰とグリッド分割](performance-grid.md#高脅威敵の斥力の距離減衰とグリッド分割)の時点 → 対応後）:

| room_size | 対応前 (sec/step) | 対応後 (sec/step) | 倍率 |
|---|---|---|---|
| 8   | 0.0239 | 0.0177 | 1.4x |
| 50  | 0.2220 | 0.0449 | 4.9x |
| 100 | 1.4487 | 0.1937 | 7.5x |

`room_size=50/100` の規模で大幅な改善が確認できた。`cProfile`
（`room_size=50`, 30ステップ）でも `FuzzyEngine.infer_with_debug()` の累積時間比率が
80〜90%から約34%まで低下したことを確認した（`radius_neighbors()`（[高脅威敵の斥力の距離減衰とグリッド分割](performance-grid.md#高脅威敵の斥力の距離減衰とグリッド分割)）が次点の
コストとして相対的に浮上している）。

### ゲームバランスへの影響（`sim_bench.BenchRunner` 実測）

8 機（4 対 4）を 2 つの乱数シードで各 30 戦し、勝敗（17-12-1 → 13-14-3、16-10-4 → 13-15-2）も撃墜数（126 → 129、127 → 126）も誤差の範囲だった。

---

## ファジィ推論のルールの前計算

導入: Issue #733

### 課題

1 戦の時間の約 2〜4 割をファジィ推論が占めていた（`cProfile`、`melee_duel` で 35.5%）。
ルールとメンバーシップ関数は戦闘中に変わらないのに、推論のたびに解釈し直していた。

### 仕組み

`FuzzyEngine` の生成時に、ルールセットを推論しやすい形へ変換する（`app/engine/fuzzy_engine.py`）。

| 処理 | 前計算するもの | 時点 |
|---|---|---|
| ファジフィケーション | 変数ごとの範囲と評価関数（`_CompiledVariable`） | 生成時 |
| ルール評価 | 条件・演算子・重み・出力のタプル（`_CompiledRule`） | 生成時 |
| 重心計算 | 積分の 200 点と、各集合のメンバーシップ度（`_CentroidGrid`） | 発火した集合の組み合わせが初めて現れたとき |

* 計算式と演算の順序は変えていない。浮動小数点の値まで変更前と同じになる
* `infer()` は `infer_with_debug()` の結果だけを返す
* **`FuzzyEngine` の生成後に `rule_set` を書き換えても、推論に反映されない。** ルールを変えるときはエンジンを作り直す。ホットリロード（`fuzzy_rule_cache.py`）は作り直すので影響しない

### 計測

1 戦あたりの CPU 時間。戦略 4 種 × `tactics.range` 2 組の 8 条件で、新旧を交互に 4 回走らせた最短。

| シナリオ | 変更前 | 変更後 | 短縮 |
|---|---|---|---|
| `melee_duel` | 0.254 秒 | 0.203 秒 | 20.0% |
| `melee_vs_ranged` | 0.225 秒 | 0.189 秒 | 15.9% |
| `ranged_gundam_zaku` | 0.125 秒 | 0.110 秒 | 12.0% |

`sim_scale_bench.py --sizes 50,100 --steps 50`（各 1 回。他の計測と並行して走らせたため目安とする）:

| room_size | 変更前 (sec/step) | 変更後 (sec/step) |
|---|---|---|
| 50 | 0.0617 | 0.0457 |
| 100 | 0.2672 | 0.1735 |

### 結果の一致

* 全 15 ルールファイル × 700 件の入力で、`infer()` と `infer_with_debug()` の戻り値が変更前と完全に一致した
* 3 シナリオ各 24 戦（同一 seed）で、計測値と全ログが変更前と完全に一致した（ログの `id` は除く）

### 採用しなかった案

* **武器選択のステップ内キャッシュ:** 機体とターゲットだけをキーにすると、試作の 24 戦中 7 戦で結果が変わった。武器選択の呼び出しの間に、攻撃によるクールダウン・EN の変化や移動が入るため。全入力をキーにすれば結果は変わらないが、推論が軽くなると効果が薄い
* **思考の間引き:** 挙動が変わるため、Issue #806 で扱う

### テスト

`backend/tests/unit/test_fuzzy_engine.py` の `TestInferenceValues`。手計算できるルールで出力値を固定する。

---

## 戦闘中のユニット表現の軽量化

導入: Issue #734

`MobileSuit` は `table=True` の SQLModel で、属性を読むたびに SQLAlchemy の計装を通る。ID は UUID 型で、辞書のキーに使うたびに文字列化していた。戦闘の入口で `BattleUnit`（`backend/app/engine/battle_unit.py`）に変換し、どちらも省く。

### 方式

| 方式 | 判断 |
|---|---|
| `__slots__` 付きクラスへ値をコピー | 不採用。速さは採用案と同じだが、戦闘後の HP や部位を元の機体へ書き戻す処理が要る |
| `table=True` でない SQLModel へ変換 | 不採用。値のコピーになり、書き戻しが要る点が上と同じ |
| `MobileSuit` と `__dict__` を共有する薄いクラス | 採用。書き戻しが要らず、`BattleResult` を作る 2 箇所はそのまま動く |

ID の文字列は変換時に 1 回だけ作り、`id_str` に持つ。`MobileSuit` にも同じ名前のプロパティがある（こちらは毎回文字列化する）。エンジン内では `str(unit.id)` ではなく `unit.id_str` を使う。

### 使い方

`BattleSimulator(*to_battle_units(player, enemies), ...)` のように、シミュレーターへ渡す直前に変換する。`run_battle()`、`main.py`、主な計測ツールで変換している。`MobileSuit` をそのまま渡しても、遅いだけで結果は同じ。

* 変換した側と元の機体は別のオブジェクト。`sim.units` の要素と元の機体を `is` で比べない。ID で引く
* `model_dump()` は元の機体で呼ぶ。`BattleUnit` は、エンジンが使う属性とメソッドだけを持つ
* DB セッションに属する機体は `ValueError` になる。計装を通さない代入は変更として検出されず、保存されないため

### 計測

| 項目 | 変更前 | 変更後 |
|---|---|---|
| `melee_duel` 6 戦の `attributes.__get__` | 1,455,377 回 | 19,032 回 |
| `melee_duel` 6 戦の `uuid.__str__` | 345,054 回 | 5,139 回 |
| `melee_duel` 1 戦 | 315 ms | 243 ms（-23%） |
| `sim_scale_bench` 8 機 | 3.62 ms/step | 3.09 ms/step（-15%） |
| `sim_scale_bench` 50 機 | 40.2 ms/step | 30.5 ms/step（-24%） |

時間は、変更前後を交互に 6 回ずつ測った中央値。`melee_duel` は `AGGRESSIVE` の先頭の条件、機体の ID とシードは固定。

変更前後で同じシードの結果が一致することを確かめた。

* `engagement_bench.py run`（フィクスチャの機体、全シナリオ・全条件、各 2 戦）: `results` が完全一致
* `run_battle()`（3 対 3 〜 8 対 8 の 6 戦）: ログ、配信用ログ、`player_info` / `enemies_info`、勝敗、撃墜数が一致

### テスト

* `tests/unit/test_battle_unit.py`: 全フィールドの読み取り、双方向の反映、セッションに属する機体の拒否、変換の有無で戦闘結果が同じ、`run_battle()` 後に元の機体の HP が更新される
