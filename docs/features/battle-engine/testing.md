# エンジンのテスト

[バトルエンジン仕様書の目次](../battle-engine-feature.md)

戦闘の結果（命中・撃破・イベントの発生）は、AI の行動選択と乱数で変わる。不安定なテストの扱いは [testing-guide.md](../../setup/testing-guide.md) の「不安定なテストの扱い」を参照。

## 乱数に左右されるテストの書き方

* 1 回の試行だけで判定しない。ステップ数に余裕を持たせるか、複数回試して「いずれかで成立する」ことを確かめる
* `tests/unit/conftest.py` の `_isolate_random_state` が、テストごとに乱数を初期化する。あるテストの `random.seed()` が、次のテストに影響しないようにするため（Issue #385）
* 同じ結果が要るとき以外は、テストで `random.seed()` を固定しない

## `test_boost_start_occurs_with_full_field` の xfail 化

6 つの障害物と 3 チームの戦闘で、ブーストが自然に始まることを確かめるテスト。3 回試しても約 15% の確率で失敗する（Issue #519）。
ブーストの開始そのものは `test_boost_start_triggered_via_engage_melee` が確実に検証しているので、`xfail`（`strict=False`）にして残している。

## 登録済みエンドポイントの確かめ方

`app.routes` を直接調べず、`app.openapi()["paths"]` を使う。FastAPI 0.137 以降は、`include_router()` で足したルーターが `path` を持たない形で入ることがあるため（Issue #387）。
