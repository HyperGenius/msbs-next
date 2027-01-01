### Frontendテスト

フロントエンドのユニットテストには `Vitest` を使用し、E2Eテストには `Playwright` を使用します。

```bash
cd frontend

# ユニットテストの実行（1回のみ実行）
npx vitest run

# 特定のテストファイルのみを実行（例: logFormatter のテスト）
npx vitest run tests/unit/logFormatter.test.ts

# テストを監視モードで起動（コード変更時に自動再実行）
npx vitest

# UIモードでテスト結果をブラウザ確認
npx vitest --ui

# E2Eテスト（準備中）
npm run test:e2e
```

画面の変更前後の撮影は [ui-shots.md](../features/ui-shots.md) を参照してください。

### Backendテスト
バックエンドのユニットテストには `pytest` を使用します。

```bash
cd backend
# ユニットテストの実行
pytest

# 特定のテストファイルのみを実行（例: test_battle.py）
pytest tests/unit/test_battle.py

# テストを詳細モードで実行
pytest -v

# テストカバレッジの測定
pytest --cov=app tests/unit
```

出力を減らすときは、`| tail` などのパイプではなく `--tb=short` か `--tb=line` を使います。

#### 並列実行

`tests/` の全件は、`pytest-xdist` で並列に実行できます。`tests/unit` だけなら数秒で終わるので、並列化は要りません。

```bash
cd backend && python -m pytest tests/ --tb=short -n 2
```

`-n auto` が最速とは限りません。8論理コアのマシンでは、`-n 2` が最速でした。

| 実行方法 | 時間 |
|---|---|
| 並列化なし | 約100秒 |
| `-n 2` | 約72秒 |
| `-n 4`・`-n auto`（8） | 約80秒 |

時間の多くは `tests/unit/test_area_shrink.py`（数千ステップの戦闘、1件で約40秒）が占めます。CPU を使い切る計算なので、ワーカーを増やすとコア間の競合で遅くなります。別の環境では、`-n 2` と `-n 4` を測って選んでください。

#### 不安定なテストの扱い

戦闘のテストには、AI の行動選択や乱数に左右され、何回か試しても一定の確率で失敗するものがあります。不安定だと分かっても、削除しないでください。

1. 同じ機構を、決定論的なテストで検証しているかを確かめます（例: `current_action` を直接設定する `test_boost_start_triggered_via_engage_melee`）。
2. 検証していなければ、決定論的なテストを先に足します。または、試行回数やターン数を見直します。
3. 検証していれば、`@pytest.mark.xfail(reason="...", strict=False)` を付けます。`reason` には、不安定な理由と代わりのテスト名を書きます（例: `test_boost_start_occurs`）。`strict=False` なら、成功しても CI は落ちません。

#### テスト間の分離

`tests/conftest.py` の `setup_master_data_db` が、テストごとに主要なテーブルを空にします。新しいテーブルを足したら、この一覧にも足してください。漏れると、残った行のせいで `assert 2 == 1` のような、関係のなさそうな失敗が別のテストで起きます（`BattleLogRecord` で実際に起きました）。

#### リトライ・バックフィルのテスト

成功すると状態が変わり、次のクエリの結果も変わるループでは、外部 I/O だけをモックします。たとえば `_run_backfill()` のテストでは、`upload_battle_log()` だけをモックします。`offload_battle_log_to_gcs()` を丸ごとモックすると `gcs_path` が更新されず、同じ行を取り続けて終わりません。

### CI と pre-commit

frontend・admin-tool・backend の静的解析とテストは、CI と pre-commit の両方で実行します。
CI が必須の関門です。pre-commit は `--no-verify` で飛ばせるため、コミット前に早く気付くための補助です。

| 対象 | CI（GitHub Actions） | pre-commit |
|---|---|---|
| frontend | `frontend-ci.yaml`: ESLint（警告も失敗）、`tsc --noEmit`、Vitest（`unit` プロジェクト） | ESLint（ステージしたファイル、警告も失敗） |
| admin-tool | `frontend-ci.yaml`: ESLint（エラーのみ失敗）、`tsc --noEmit`、Vitest | ESLint（ステージしたファイル、エラーのみ失敗） |
| backend | `backend-ci.yaml`: Ruff、mypy、pytest | Ruff、mypy |

* `frontend-ci.yaml` は PR ごとに常に起動します。変更の無いディレクトリと、`.md` だけを変えたディレクトリのジョブはスキップされ、成功として扱われます（Branch protection で必須チェックにしても、対象外の PR が止まらないようにするため）。
* admin-tool は、react-hook-form の `watch()` で `react-hooks/incompatible-library` の警告が残っているため、警告では失敗にしません。
* frontend の Vitest の `storybook` プロジェクトはブラウザ（Playwright）が要るため、CI では実行しません。

pre-commit の ESLint は、各ディレクトリにインストール済みの ESLint を使います。事前に `npm install` を実行してください。

mypy は、CI と pre-commit のどちらも `backend/` で `uv run mypy .` を実行します。版は `backend/uv.lock`、対象と除外は `backend/pyproject.toml` の `[tool.mypy]` で決まります。

```bash
# フックのインストール（初回のみ）
pre-commit install

# 全ファイルに対して手動で実行
pre-commit run --all-files
```
