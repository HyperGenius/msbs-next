# 定期バトルを手元のマシンで実行する

開発中は、定期バトルのバッチを Mac か Raspberry Pi で動かす（Issue #748）。クラウドの毎日の自動実行は止めてあり、手動実行だけを残している。

バッチは手元から本番の Neon に接続する。結果は、本番の画面でそのまま見られる。

## 動かす場所の選び方

| | Raspberry Pi | Mac |
|---|---|---|
| 仕組み | systemd timer | launchd |
| 21:00 に電源が切れていた | 次の起動時に実行する | その日は実行しない |
| 21:00 にスリープしていた | （スリープしない） | 復帰したときに実行する |

毎日決まった時刻に動かすなら、常時起動の Raspberry Pi が向いている。

**自動実行を設定するのは1台だけにする。** 複数で同時に動くと、同じバトルを二重に処理する恐れがある。手動で実行するときも、ほかの実行と重ねない。

## 準備

必要なもの: Git、[uv](https://docs.astral.sh/uv/) 0.8.20。Raspberry Pi は 64bit の OS を使う。

開発用とは別に、バッチ専用のクローンを作る。`run.sh` は、実行のたびに `main` を最新にする。`main` 以外のブランチでは動かない。

```bash
curl -LsSf https://astral.sh/uv/0.8.20/install.sh | sh   # uv が無い場合

git clone https://github.com/HyperGenius/msbs-next.git ~/msbs-batch
cd ~/msbs-batch/backend
(umask 077 && touch .env)   # 自分だけが読めるファイルにする
```

`.env` に次の1行を書く。値は、開発用の `backend/.env` と同じもの。

```
NEON_DATABASE_URL=...
```

## 手動で実行する

```bash
~/msbs-batch/backend/scripts/local_batch/run.sh
```

21:00 を待たずに、エントリー済みのバトルをその場で処理する。

作業中のブランチのコードを試すときは、本番 DB を使わない。手元の PostgreSQL などを `NEON_DATABASE_URL` に指定して、`scripts/run_batch.py` を直接実行する。

## 毎日21:00に実行する

### Raspberry Pi（systemd）

```bash
cd ~/msbs-batch/backend/scripts/local_batch
mkdir -p ~/.config/systemd/user
sed "s|__REPO_DIR__|$HOME/msbs-batch|g" msbs-batch.service > ~/.config/systemd/user/msbs-batch.service
cp msbs-batch.timer ~/.config/systemd/user/

sudo loginctl enable-linger "$USER"   # ログインしていなくても動かす
systemctl --user daemon-reload
systemctl --user enable --now msbs-batch.timer
```

| 操作 | コマンド |
|---|---|
| 次の実行時刻 | `systemctl --user list-timers msbs-batch.timer` |
| 今すぐ実行 | `systemctl --user start msbs-batch.service` |
| ログ | `journalctl --user -u msbs-batch.service` |
| 停止 | `systemctl --user disable --now msbs-batch.timer` |

### Mac（launchd）

```bash
cd ~/msbs-batch/backend/scripts/local_batch
sed -e "s|__REPO_DIR__|$HOME/msbs-batch|g" -e "s|__HOME__|$HOME|g" com.msbs-next.batch.plist \
  > ~/Library/LaunchAgents/com.msbs-next.batch.plist
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.msbs-next.batch.plist
```

| 操作 | コマンド |
|---|---|
| 今すぐ実行 | `launchctl kickstart "gui/$(id -u)/com.msbs-next.batch"` |
| ログ | `tail -f ~/Library/Logs/msbs-batch.log` |
| 停止 | `launchctl bootout "gui/$(id -u)/com.msbs-next.batch"` の後、`~/Library/LaunchAgents/com.msbs-next.batch.plist` を消す |

## バトル結果を Slack に通知する

バッチの後に、自分のバトル結果を Slack で受け取れる。文面は [battle-result-notification.md](../features/battle-result-notification.md) を参照。

1. Slack の [Incoming Webhook](https://api.slack.com/messaging/webhooks) を作り、URL を控える
2. バッチを動かすマシンの `backend/.env` に次の3行を足す

```
BATTLE_RESULT_SLACK_WEBHOOK_URL=...
BATTLE_RESULT_NOTIFY_USER_IDS=user_xxxx
FRONTEND_BASE_URL=https://msbs-next.liber-biz.com
```

`BATTLE_RESULT_NOTIFY_USER_IDS` は、本番の Clerk の User ID（カンマ区切り）。Clerk のダッシュボードの Users か、バッチのログの「報酬付与 (user_...)」で分かる。

Webhook URL を知っている人は誰でも投稿できる。Git やログに残さない。

送信に失敗しても、バトルの結果は保存される。再送はしない。

## 戦闘ログの保存先

- **再生用のログ**: DB（`battle_logs`）に入る。Cloud Run で動かしたときと同じ
- **解析用のログ**: GCS に保存する。`BATTLE_LOG_GCS_BUCKET` が無い環境では保存に失敗し、`Failed to upload analysis log` とトレースバックが出る。バトルの結果と再生には影響しない

解析用のログも残すときは、`.env` に `BATTLE_LOG_GCS_BUCKET` を書き、`gcloud auth application-default login` を実行する。

## 失敗したとき

エントリーは DB に残り、次の実行で処理される。原因を直して、手動で実行してもよい。

## 費用の目安

2026-12-28 に、直近30日の Cloud Run の課金対象時間を調べた。

| 対象 | 課金対象時間 | 割り当て |
|---|---|---|
| API（`msbs-next-api-prod`） | 約28,800秒 | 1 vCPU・1 GiB |
| バッチ（`msbs-next-batch-prod`） | 約240秒 | 2 vCPU・2 GiB |

[無料枠](https://cloud.google.com/run/pricing)は月 240,000 vCPU 秒・450,000 GiB 秒で、同じ請求先アカウントのプロジェクトで共有する。バッチを手元に移しても、Cloud Run の費用はほとんど変わらない見込み。実際の請求額は、GCP コンソールの「お支払い」で確かめる。

## クラウドの自動実行に戻す

1. 手元の自動実行を止める
2. `.github/workflows/scheduled-battle.yaml` の `on:` に `schedule`（`cron: '0 12 * * *'`）を戻す

GitHub Actions の `schedule` は、2026年12月に中央値で約8時間遅れた。時刻どおりに動かすなら、Cloud Scheduler から Cloud Run Jobs を呼ぶ。
