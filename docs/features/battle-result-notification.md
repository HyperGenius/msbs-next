# バトル結果の Slack 通知

定期バトルの結果を Slack に送り、リンクから該当バトルの詳細を直接開く（Issue #753）。
設定手順は [local-batch.md](../infrastructure/local-batch.md#バトル結果を-slack-に通知する) を参照。

* 通知: `backend/app/services/battle_notification_service.py`
* 呼び出し元: `backend/scripts/run_batch.py` の `_save_battle_results()`（結果をコミットした後）
* リンク先: `frontend/src/app/history/`

## 送る条件

| 状況 | 動作 |
|---|---|
| `BATTLE_RESULT_SLACK_WEBHOOK_URL` が未設定 | 何もしない |
| `BATTLE_RESULT_NOTIFY_USER_IDS` が未設定 | 警告をログに出し、送らない |
| 対象のユーザーの結果 | 1バトル1通で送る |
| 対象でないプレイヤー・NPC の結果 | 送らない |
| 送信の失敗（5秒でタイムアウト） | 警告をログに出し、バッチを続ける。再送しない |

ソロミッション（即時実行）と、バッチ自体の失敗は通知しない。
Webhook URL は秘密情報なので、失敗したときは例外の型名かステータスコードだけをログに出す。

## 文面

```
【勝利】Zaku II｜撃墜 2・生還｜戦利品: グフ の設計図
（一言ログ）
▶ バトルを見る
```

作戦では、見出しが「【作戦成功】撤退支援｜Zaku II」の形になる。
値が無い項目は省く。`FRONTEND_BASE_URL` が未設定なら、リンクを付けない。

## 詳細を直接開くリンク

`/history?battle=<BattleResult.id>` で、詳細モーダルが開いた状態になる。

* 履歴の最新50件から探す。見つからなければ、一覧だけを表示する
* モーダルを閉じると、クエリを外す
* 未ログインなら、ログイン後に同じ URL へ戻る。戻り先は同じサイトの中だけに限る（`utils/signInRedirect.ts`）
