#!/usr/bin/env python3
# backend/scripts/run_batch.py
"""定期実行バッチスクリプト.

このスクリプトは以下の処理を行います:
1. マッチング: OPENルームのエントリーをグループ化し、不足分をNPCで埋める
2. シミュレーション: 各ルームで戦闘を実行
3. 結果保存: BattleResultを保存し、ルームのステータスを更新
4. 通知: 設定したユーザーの結果を Slack に送信
"""

import os
import random
import sys
import traceback
import uuid

# パスを通す
sys.path.append(os.path.join(os.path.dirname(__file__), ".."))

from sqlmodel import Session, select

from app.db import engine
from app.engine.battle_digest import compute_unit_kill_ids
from app.engine.replay_log import to_replay_logs
from app.engine.simulation import BattleSimulator
from app.models.models import (
    BattleEntry,
    BattleLogRecord,
    BattleResult,
    BattleRoom,
    LootItem,
    Mission,
    MobileSuit,
)
from app.services.battle_digest_service import compute_battle_digest_fields
from app.services.battle_execution import (
    DEFAULT_MAX_STEPS,
    build_battlefield_view_fields,
    build_unit_view_fields,
    prepare_battle_units,
    resolve_team_id,
    run_battle,
    snapshot_to_mobile_suit,
)
from app.services.battle_log_storage_service import save_analysis_log
from app.services.battle_notification_service import notify_battle_results
from app.services.battle_room_service import BattleRoomService
from app.services.drop_service import DropScope, DropService
from app.services.matching_service import MatchingService
from app.services.mission_battle import (
    WIN_LOSS_BY_OBJECTIVE_STATUS,
    build_mission_battle,
    objective_result_fields,
)
from app.services.mission_master_loader import load_mission_masters
from app.services.pilot_service import PilotService
from app.services.pilot_snapshot import collect_unit_pilots
from app.services.ranking_service import RankingService
from app.services.theater_service import BattleConditions, TheaterService

# Cloud Run Jobs 並列実行対応スタブ（将来の並列化に備えた環境変数読み取り）
_CLOUD_RUN_TASK_INDEX = int(os.environ.get("CLOUD_RUN_TASK_INDEX", 0))
_CLOUD_RUN_TASK_COUNT = int(os.environ.get("CLOUD_RUN_TASK_COUNT", 1))

_MAX_SIMULATION_STEPS = int(os.environ.get("MAX_SIMULATION_STEPS", DEFAULT_MAX_STEPS))


def _check_env() -> None:
    """必須環境変数の存在を確認する."""
    if not os.environ.get("NEON_DATABASE_URL"):
        print("ERROR: 環境変数 NEON_DATABASE_URL が設定されていません。")
        sys.exit(1)


def run_matching_phase(session: Session) -> list[BattleRoom]:
    """マッチングフェーズ: エントリーをルームに割り当てる.

    Args:
        session: データベースセッション

    Returns:
        マッチング完了したルームのリスト
    """
    print("=" * 60)
    print("マッチングフェーズを開始")
    print("=" * 60)

    matching_service = MatchingService(session)
    rooms = matching_service.create_rooms()

    print(f"\nマッチング完了: {len(rooms)} ルームが準備完了")
    return rooms


def run_simulation_phase(session: Session) -> int:
    """シミュレーションフェーズ: WAITINGルームで戦闘を実行.

    Args:
        session: データベースセッション

    Returns:
        処理に失敗したルームの数
    """
    print("\n" + "=" * 60)
    print("シミュレーションフェーズを開始")
    print("=" * 60)

    # WAITING状態のルームを取得
    statement = select(BattleRoom).where(BattleRoom.status == "WAITING")
    waiting_rooms = list(session.exec(statement).all())

    if not waiting_rooms:
        print("実行対象のルームがありません")
        return 0

    print(f"{len(waiting_rooms)} ルームで戦闘を実行します\n")

    failed_count = 0
    for room in waiting_rooms:
        room_id = room.id
        try:
            print(f"ルームID: {room_id} の処理を開始")
            _process_room(session, room)
            print(f"ルームID: {room_id} の処理が完了しました\n")
        except Exception as e:
            # DB のエラーの後は、ロールバックするまでセッションを使えない。
            session.rollback()
            failed_count += 1
            print(f"エラー: ルームID {room_id} の処理中にエラーが発生しました")
            print(f"  {e}")
            traceback.print_exc()
            # エラーが発生してもルームの処理を継続
            continue
    return failed_count


def _mission_bounty(
    room: BattleRoom,
    kill_ids: list[uuid.UUID],
    live_units_by_id: dict[str, MobileSuit],
) -> tuple[int, int]:
    """作戦ルームで撃破したエースの懸賞金 (経験値, クレジット) を返す.

    バトルロイヤルのエースには払わない。バトルロイヤルの報酬を変えないため。
    """
    if room.mission_id is None:
        return 0, 0
    return PilotService.calculate_bounty(
        live_units_by_id[str(unit_id)]
        for unit_id in kill_ids
        if str(unit_id) in live_units_by_id
    )


def _save_battle_results(
    session: Session,
    room: BattleRoom,
    player_entries: list[BattleEntry],
    npc_entries: list[BattleEntry],
    simulator: BattleSimulator,
    primary_player_win: bool,
    player_unit: MobileSuit,
    enemy_units: list[MobileSuit],
    steps_used: int = 0,
    rng: random.Random | None = None,
    conditions: BattleConditions | None = None,
) -> None:
    """戦闘結果を保存し報酬を付与.

    Args:
        session: データベースセッション
        room: ルーム
        player_entries: プレイヤーエントリーリスト
        npc_entries: NPCエントリーリスト
        simulator: シミュレーター
        primary_player_win: 勝利フラグ
        player_unit: プレイヤーユニット（スナップショット保存用。実バトルでは
            シミュレーションによって current_hp 等が最終状態まで更新済み）
        enemy_units: 敵ユニットリスト（スナップショット保存用。同上）
        steps_used: シミュレーションが消費したステップ数（ダイジェストの
            長期戦判定に使用。テスト等でシミュレーションを行わない場合は0のままでよい）
        rng: 戦利品の抽選に使う乱数生成器。省略時はシードなしで生成する
        conditions: 戦闘に適用した戦域の条件。省略時は既定の条件（宇宙・濃度0）
    """
    conditions = conditions or BattleConditions()
    drop_scope = (
        DropScope.for_battle(conditions.theater_id)
        if room.mission_id is None
        else DropScope.mission(room.mission_id)
    )
    pilot_service = PilotService(session)
    drop_rng = rng or random.Random()
    # entry.mobile_suit_snapshot はエントリー時点（バトル前）のHPしか持たないため、
    # ダイジェスト集計にはシミュレーションで実際に更新された live なユニットを使う
    all_units = [player_unit, *enemy_units]
    live_units_by_id = {str(u.id): u for u in all_units}
    battlefield_fields = build_battlefield_view_fields(simulator)

    # バトルログをルーム単位で1件保存（全参加者で共有）
    #
    # GCSへのオフロード（Issue #493）はここでは行わない。この時点ではまだ
    # session.commit()前で行がコミットされておらず、offload_battle_log_to_gcs()
    # が開く別セッションからのUPDATEがこの行のロック解放待ちでブロックされる
    # ため。バッチ実行のリプレイは実行直後に閲覧されるものでもないため、
    # `scripts/maintenance/offload_battle_logs_to_gcs.py` の定期実行による
    # 非同期オフロード（新規作成分・失敗再試行分の両方を兼ねる）に任せる。
    battle_log_record = BattleLogRecord(
        room_id=room.id,
        logs=to_replay_logs(simulator.logs),
    )
    session.add(battle_log_record)
    session.flush()
    # コミットの後に属性を読むと、大きな logs ごと DB から読み直す。
    battle_log_id = battle_log_record.id

    battle_results: list[BattleResult] = []

    # 抽選は全プレイヤーで同じ drop_rng を使う。
    # DBの取得順は保証されないため、処理順をエントリー日時で固定する。
    for entry in sorted(player_entries, key=lambda e: (e.created_at, str(e.id))):
        # バトルロイヤルでは各プレイヤーが別チームなので、自分のチームから見た結果で決める。
        # 作戦ではプレイヤーと友軍が1チームになるため、戦闘に渡した機体のチームを使う。
        entry_unit = snapshot_to_mobile_suit(entry.mobile_suit_snapshot)
        live_unit = live_units_by_id.get(str(entry_unit.id))
        entry_team_id = (
            live_unit.team_id
            if live_unit is not None and live_unit.team_id is not None
            else resolve_team_id(entry_unit)
        )
        objective_result = simulator.evaluate_objective(entry_team_id)
        individual_win_loss = WIN_LOSS_BY_OBJECTIVE_STATUS[objective_result.status]
        # 勝敗に関わらず自機の撃破数をそのまま使う（main.py のソロミッション経路と
        # 揃える）。敗北時に0へ丸めると、LOSE時のダイジェストタグ判定
        # （kills>=1 なら「力戦及ばず」）が常に「完敗」にしかならず、報酬の
        # 撃墜ボーナスも失われてしまう（Copilotレビュー指摘、PR #472）。
        kill_ids = compute_unit_kill_ids(simulator.logs, entry_unit.id)
        individual_kills = len(kill_ids)

        # 報酬の計算と付与（BattleResult作成前にlevel_beforeを確定）
        exp_gained = 0
        credits_gained = 0
        level_before = 0
        level_after = 0
        level_up = False
        # 所持設計図の source_battle_id に使うため、バトル結果IDを先に決める。
        battle_result_id = uuid.uuid4()
        loot: list[LootItem] = []

        if entry.user_id:
            try:
                pilot_name = entry.mobile_suit_snapshot.get("name", "Unknown Pilot")
                pilot = pilot_service.get_or_create_pilot(entry.user_id, pilot_name)
                level_before = pilot.level

                exp_gained, credits_gained = pilot_service.calculate_battle_rewards(
                    win=individual_win_loss == "WIN",
                    kills=individual_kills,
                    objective_result=objective_result,
                )
                bounty_exp, bounty_credits = _mission_bounty(
                    room, kill_ids, live_units_by_id
                )
                exp_gained += bounty_exp
                credits_gained += bounty_credits

                pilot, reward_logs = pilot_service.add_rewards(
                    pilot, exp_gained, credits_gained
                )

                level_after = pilot.level
                level_up = level_after > level_before

                print(f"  報酬付与 ({entry.user_id}): {', '.join(reward_logs)}")

            except Exception as e:
                print(f"  警告: 報酬付与エラー ({entry.user_id}): {e}")
                traceback.print_exc()

            try:
                loot = DropService.roll(
                    session,
                    entry.user_id,
                    drop_scope,
                    is_win=individual_win_loss == "WIN",
                    battle_result_id=battle_result_id,
                    rng=drop_rng,
                )
                for item in loot:
                    print(
                        f"  戦利品 ({entry.user_id}): {item.blueprint_id or item.tech_id}"
                    )
            except Exception as e:
                print(f"  警告: 戦利品の抽選エラー ({entry.user_id}): {e}")
                traceback.print_exc()

        # player_info はエントリー時点、enemies_info は戦闘後の状態を保存する。
        entry_unit_for_info = snapshot_to_mobile_suit(entry.mobile_suit_snapshot)
        unit_fields = build_unit_view_fields(entry_unit_for_info, all_units)

        # 戦闘ダイジェスト（一言ログ）を生成する（Issue #415）
        # live_units_by_id から取れない場合（テスト等）はHPが不明なため pre-battle
        # スナップショットにフォールバックする。BattleResultのもう一つの生成箇所
        # main.py と共通のヘルパーを使う（個別実装すると更新漏れが起きるため）
        live_entry_unit = live_units_by_id.get(
            str(entry_unit_for_info.id), entry_unit_for_info
        )
        digest_fields = compute_battle_digest_fields(
            session=session,
            user_id=entry.user_id,
            player=live_entry_unit,
            logs=simulator.logs,
            kills=individual_kills,
            win_loss=individual_win_loss,
            steps_used=steps_used,
            max_steps=_MAX_SIMULATION_STEPS,
            enemy_count=len(unit_fields["enemies_info"]),
            terrain_grade=simulator.get_terrain_grade(live_entry_unit),
        )

        battle_result = BattleResult(
            id=battle_result_id,
            user_id=entry.user_id,
            mission_id=room.mission_id,
            room_id=room.id,
            battle_log_id=battle_log_record.id,
            win_loss=individual_win_loss,
            environment=conditions.environment,
            theater_id=conditions.theater_id,
            minovsky_density=conditions.minovsky_density,
            ms_snapshot=entry.mobile_suit_snapshot,
            kills=individual_kills,
            exp_gained=exp_gained,
            credits_gained=credits_gained,
            level_before=level_before,
            level_after=level_after,
            level_up=level_up,
            is_read=False,
            loot=[item.model_dump() for item in loot],
            **objective_result_fields(objective_result, simulator),
            **unit_fields,
            **battlefield_fields,
            **digest_fields,
        )
        session.add(battle_result)
        battle_results.append(battle_result)

    # NPC の成長処理
    for npc_entry in npc_entries:
        if npc_entry.user_id:
            try:
                npc_pilot = pilot_service.get_npc_pilot(npc_entry.user_id)
                if npc_pilot:
                    npc_unit = snapshot_to_mobile_suit(npc_entry.mobile_suit_snapshot)
                    npc_team_id = resolve_team_id(npc_unit)
                    npc_win = simulator.evaluate_objective(npc_team_id).is_success
                    exp_gained, credits_gained = pilot_service.calculate_battle_rewards(
                        win=npc_win,
                        kills=0,
                    )
                    npc_pilot, reward_logs = pilot_service.add_rewards(
                        npc_pilot, exp_gained, credits_gained
                    )
                    print(f"  NPC成長 ({npc_pilot.name}): {', '.join(reward_logs)}")
            except Exception as e:
                print(f"  警告: NPC成長エラー ({npc_entry.user_id}): {e}")
                traceback.print_exc()

    room.status = "COMPLETED"
    session.add(room)
    session.commit()

    # コミットの後に保存する。アップロード中にトランザクションを開いたままにしないため。
    save_analysis_log(battle_log_id, simulator.logs)

    notify_battle_results(session, battle_results)


def _process_room(session: Session, room: BattleRoom) -> None:
    """個別ルームの戦闘シミュレーションを実行.

    Args:
        session: データベースセッション
        room: 処理対象のルーム
    """
    # エントリーを取得
    entry_statement = select(BattleEntry).where(BattleEntry.room_id == room.id)
    entries = list(session.exec(entry_statement).all())

    if not entries:
        print("  警告: エントリーが見つかりません")
        return

    print(f"  参加者: {len(entries)} 機")

    # プレイヤーとNPCに分ける
    player_entries = [e for e in entries if not e.is_npc]
    npc_entries = [e for e in entries if e.is_npc]

    if not player_entries:
        print("  警告: プレイヤーエントリーがありません")
        return

    conditions = TheaterService.battle_conditions(
        session, room.theater_id, room.minovsky_density
    )
    unit_pilots = collect_unit_pilots(e.mobile_suit_snapshot for e in entries)

    if room.mission_id is None:
        player_unit, enemy_units = prepare_battle_units(
            player_entries[0].mobile_suit_snapshot,
            [e.mobile_suit_snapshot for e in player_entries[1:] + npc_entries],
        )
        # 計算は数分かかる。トランザクションを開いたままにすると、DB に接続を切られる。
        session.commit()
        outcome = run_battle(
            player_unit,
            enemy_units,
            conditions,
            max_steps=_MAX_SIMULATION_STEPS,
            unit_pilots=unit_pilots,
        )
    else:
        mission = session.get(Mission, room.mission_id)
        if mission is None:
            print(f"  警告: 作戦 {room.mission_id} が見つかりません")
            return
        print(f"  作戦: {mission.name} (目標: {mission.objective_config().type})")
        # 作戦ルームに NPC のエントリーは無い。プレイヤーは全員同じチームで出る。
        player_unit, other_players = prepare_battle_units(
            player_entries[0].mobile_suit_snapshot,
            [e.mobile_suit_snapshot for e in player_entries[1:]],
        )
        for unit in other_players:
            unit.side = "PLAYER"
        try:
            setup = build_mission_battle(
                mission,
                [player_unit, *other_players],
                conditions,
                masters=load_mission_masters(session, mission),
            )
        except ValueError as e:
            print(f"  警告: 作戦 {mission.id} を組み立てられません: {e}")
            return
        conditions = setup.conditions
        enemy_units = [*other_players, *setup.mission_units]
        session.commit()
        outcome = run_battle(
            player_unit,
            enemy_units,
            conditions,
            max_steps=_MAX_SIMULATION_STEPS,
            objective=setup.objective,
            retreat_points=setup.retreat_points,
            unit_assignments=setup.unit_assignments,
            suppression=setup.suppression,
            unit_pilots=unit_pilots | setup.unit_pilots,
        )

    print(f"  プレイヤー: {player_unit.name}")
    print(f"  敵機・友軍: {len(enemy_units)} 機")
    print(
        f"  戦域: {conditions.theater_id or 'なし'} / 環境: {conditions.environment}"
        f" / ミノフスキー濃度: {conditions.minovsky_density}"
    )
    print(f"  戦闘終了 (経過時間: {outcome.simulator.elapsed_time:.1f}s)")

    if outcome.player_win:
        print(f"  結果: プレイヤー勝利 (撃墜: {outcome.kills}機)")
    else:
        print(f"  結果: プレイヤー敗北 (撃墜: {outcome.kills}機)")

    # 結果保存
    _save_battle_results(
        session,
        room,
        player_entries,
        npc_entries,
        outcome.simulator,
        outcome.player_win,
        player_unit,
        enemy_units,
        outcome.steps_used,
        conditions=conditions,
    )

    print("  結果を保存しました")


def create_next_open_room(session: Session) -> None:
    """次の募集期間用の OPEN ルームを作成する.

    Args:
        session: データベースセッション
    """
    print("\n" + "=" * 60)
    print("次回バトル用ルーム作成フェーズを開始")
    print("=" * 60)

    room, created = BattleRoomService.get_or_create_open_room(session)
    if not created:
        print("既存のOPENルームが存在します。スキップします。")
        print(f"  ルームID: {room.id}")
        print(f"  予定時刻: {room.scheduled_at}")
        return

    print("新しいOPENルームを作成しました")
    print(f"  ルームID: {room.id}")
    print(f"  予定時刻: {room.scheduled_at}")
    print(f"  戦域: {room.theater_id} (ミノフスキー濃度: {room.minovsky_density})")


def update_rankings(session: Session) -> None:
    """ランキング更新フェーズ: バトル結果を集計してランキングを更新.

    Args:
        session: データベースセッション
    """
    print("\n" + "=" * 60)
    print("ランキング更新フェーズを開始")
    print("=" * 60)

    ranking_service = RankingService(session)
    ranking_service.calculate_ranking()

    print("ランキングを更新しました")


def main() -> None:
    """メイン処理."""
    print("\n" + "=" * 60)
    print("定期実行バッチを開始")
    if _CLOUD_RUN_TASK_COUNT > 1:
        print(f"タスクインデックス: {_CLOUD_RUN_TASK_INDEX} / {_CLOUD_RUN_TASK_COUNT}")
    print("=" * 60 + "\n")

    with Session(engine) as session:
        # フェーズ1: マッチング
        run_matching_phase(session)

        # フェーズ2: シミュレーション
        failed_count = run_simulation_phase(session)

        # フェーズ3: ランキング更新
        update_rankings(session)

        # フェーズ4: 次回バトル用のルームを作成
        create_next_open_room(session)

    print("\n" + "=" * 60)
    print("定期実行バッチが完了しました")
    print("=" * 60)

    if failed_count > 0:
        print(f"ERROR: {failed_count} ルームの処理に失敗しました")
        sys.exit(1)


if __name__ == "__main__":
    _check_env()
    try:
        main()
    except Exception as e:
        print(f"\n致命的なエラー: {e}")
        traceback.print_exc()
        sys.exit(1)
