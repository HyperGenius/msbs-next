"""Tests for run_batch._save_battle_results."""

from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from sqlmodel import Session, SQLModel, create_engine

from app.db import json_serializer
from app.engine.objectives import AnnihilationObjective, ObjectiveResult
from app.models.models import (
    BattleEntry,
    BattleLog,
    BattleResult,
    BattleRoom,
    MobileSuit,
    Vector3,
    Weapon,
)


@pytest.fixture
def in_memory_session():
    """Create an in-memory SQLite session for testing."""
    engine = create_engine("sqlite:///:memory:", json_serializer=json_serializer)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _make_snapshot(name: str = "Test Gundam") -> dict:
    suit = MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        armor=50,
        mobility=1.5,
        position=Vector3(x=0, y=0, z=0),
        weapons=[Weapon(id="w1", name="Beam Rifle", power=100, range=500, accuracy=80)],
        side="PLAYER",
    )
    return suit.model_dump()


def _make_room(session: Session) -> BattleRoom:
    from datetime import UTC, datetime

    room = BattleRoom(status="WAITING", scheduled_at=datetime.now(UTC))
    session.add(room)
    session.commit()
    session.refresh(room)
    return room


def _make_entry(
    session: Session, room: BattleRoom, user_id: str, snapshot: dict
) -> BattleEntry:
    suit = MobileSuit(
        name=snapshot["name"],
        max_hp=snapshot["max_hp"],
        current_hp=snapshot["current_hp"],
        armor=snapshot["armor"],
        mobility=snapshot["mobility"],
        position=Vector3(x=0, y=0, z=0),
        weapons=[Weapon(id="w1", name="Beam Rifle", power=100, range=500, accuracy=80)],
        side="PLAYER",
    )
    session.add(suit)
    session.commit()
    session.refresh(suit)

    entry = BattleEntry(
        user_id=user_id,
        room_id=room.id,
        mobile_suit_id=suit.id,
        mobile_suit_snapshot=snapshot,
    )
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return entry


def _make_simulator_mock(units, logs=None):
    sim = MagicMock()
    sim.get_terrain_grade.return_value = "A"
    sim.units = units
    sim.logs = logs or []

    def evaluate_objective(team_id: str | None) -> ObjectiveResult:
        return AnnihilationObjective().evaluate(units, {}, team_id)

    sim.evaluate_objective.side_effect = evaluate_objective
    return sim


def test_save_battle_results_sets_detail_fields(in_memory_session):
    """BattleResult に詳細フィールドが正しくセットされること."""
    from sqlmodel import select

    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    snapshot = _make_snapshot("Hero Gundam")
    # スナップショットの team_id を明示的にセット（勝利判定のため）
    entry_suit = MobileSuit(
        **{k: v for k, v in snapshot.items() if k in MobileSuit.model_fields}
    )
    snapshot["team_id"] = (
        str(entry_suit.id) if entry_suit.team_id is None else entry_suit.team_id
    )

    entry = _make_entry(session, room, "user_hero", snapshot)

    # シミュレーター: エントリー機体が生存（勝利）
    from app.services.battle_execution import snapshot_to_mobile_suit

    alive_unit = snapshot_to_mobile_suit(dict(snapshot))
    alive_unit.current_hp = 500
    alive_unit.team_id = snapshot["team_id"]

    player_unit = snapshot_to_mobile_suit(dict(snapshot))
    player_unit.side = "PLAYER"
    player_unit.team_id = snapshot["team_id"]

    # player_unit が撃破した敵1機ぶんのログ（ATTACK直後にDESTROYEDが続く場合、
    # DESTROYEDログのactor_idは被撃破ユニット自身のため、直前のATTACKログの
    # actor_idが撃破者とみなされる）
    destroyed_enemy_id = uuid4()
    logs = [
        BattleLog(
            timestamp=0.0,
            actor_id=player_unit.id,
            action_type="ATTACK",
            target_id=destroyed_enemy_id,
            message="attack",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
        BattleLog(
            timestamp=0.0,
            actor_id=destroyed_enemy_id,
            action_type="DESTROYED",
            message="destroyed",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
    ]
    simulator = _make_simulator_mock([alive_unit], logs=logs)

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=True,
        player_unit=player_unit,
        enemy_units=[],
    )

    results = list(
        session.exec(select(BattleResult).where(BattleResult.room_id == room.id)).all()
    )
    assert len(results) == 1
    result = results[0]

    # 詳細フィールドが保存されていること
    assert result.ms_snapshot is not None
    assert result.ms_snapshot["name"] == "Hero Gundam"
    assert result.kills == 1
    assert result.exp_gained > 0
    assert result.credits_gained > 0
    assert result.level_before == 1  # 新規パイロットのデフォルトレベル
    assert result.level_after >= result.level_before
    assert result.level_up == (result.level_after > result.level_before)
    assert result.is_read is False
    assert result.win_loss == "WIN"
    # battle_log_id が設定されていること
    assert result.battle_log_id is not None


def test_save_battle_results_lose(in_memory_session):
    """敗北時は撃破ログが無ければ kills=0、報酬が少ないこと."""
    from sqlmodel import select

    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    snapshot = _make_snapshot("Loser Zaku")
    snapshot["team_id"] = str(uuid4())  # 生存チームに含まれないID

    entry = _make_entry(session, room, "user_loser", snapshot)

    # 生存ユニットに entry のチームIDを含めない（敗北）
    other_unit = MobileSuit(
        name="Other",
        max_hp=1000,
        current_hp=500,
        armor=50,
        mobility=1.0,
        position=Vector3(x=0, y=0, z=0),
        weapons=[Weapon(id="w2", name="Rifle", power=50, range=300, accuracy=70)],
    )
    other_unit.team_id = str(uuid4())

    simulator = _make_simulator_mock([other_unit])

    player_unit = snapshot_to_mobile_suit(dict(snapshot))
    player_unit.side = "PLAYER"

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=False,
        player_unit=player_unit,
        enemy_units=[other_unit],
    )

    results = list(
        session.exec(select(BattleResult).where(BattleResult.room_id == room.id)).all()
    )
    assert len(results) == 1
    result = results[0]

    assert result.win_loss == "LOSE"
    assert result.kills == 0
    assert result.is_read is False
    assert result.ms_snapshot["name"] == "Loser Zaku"


def test_save_battle_results_lose_with_kills_are_preserved(in_memory_session):
    """敗北しても自機が撃破した数はkillsに残ること（撃墜ボーナス・ダイジェスト用）.

    以前は LOSE 時に個別撃破数を一律0へ丸めていたため、報酬の撃墜ボーナスが
    失われるだけでなく、LOSE時のダイジェストタグ判定（kills>=1で「力戦及ばず」、
    kills==0で「完敗」）が常に「完敗」にしかならない不具合があった（PR #472
    Copilotレビュー指摘）。
    """
    from sqlmodel import select

    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    snapshot = _make_snapshot("Doomed Zaku")
    snapshot["team_id"] = str(uuid4())  # 生存チームに含まれないID

    entry = _make_entry(session, room, "user_doomed", snapshot)

    player_unit = snapshot_to_mobile_suit(dict(snapshot))
    player_unit.side = "PLAYER"
    player_unit.team_id = snapshot["team_id"]
    player_unit.current_hp = 0  # 敗北（撃破された）

    # 生存ユニットに entry のチームIDを含めない（敗北）が、道連れに1機撃破している
    other_unit = MobileSuit(
        name="Other",
        max_hp=1000,
        current_hp=500,
        armor=50,
        mobility=1.0,
        position=Vector3(x=0, y=0, z=0),
        weapons=[Weapon(id="w2", name="Rifle", power=50, range=300, accuracy=70)],
    )
    other_unit.team_id = str(uuid4())

    destroyed_enemy_id = uuid4()
    logs = [
        BattleLog(
            timestamp=0.0,
            actor_id=player_unit.id,
            action_type="ATTACK",
            target_id=destroyed_enemy_id,
            message="attack",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
        BattleLog(
            timestamp=0.1,
            actor_id=destroyed_enemy_id,
            action_type="DESTROYED",
            message="destroyed",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
    ]
    simulator = _make_simulator_mock([other_unit], logs=logs)

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=False,
        player_unit=player_unit,
        enemy_units=[other_unit],
    )

    results = list(
        session.exec(select(BattleResult).where(BattleResult.room_id == room.id)).all()
    )
    assert len(results) == 1
    result = results[0]

    assert result.win_loss == "LOSE"
    assert result.kills == 1
    assert result.digest_tag == "力戦及ばず"


def test_save_battle_results_snapshot_immutability(in_memory_session):
    """BattleResult の ms_snapshot がエントリー時のスナップショットと一致すること."""
    from sqlmodel import select

    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    original_snapshot = _make_snapshot("Immutable Gundam")
    original_snapshot["team_id"] = str(uuid4())

    entry = _make_entry(session, room, "user_immutable", original_snapshot)

    alive_unit = snapshot_to_mobile_suit(dict(original_snapshot))
    alive_unit.current_hp = 100
    alive_unit.team_id = original_snapshot["team_id"]

    simulator = _make_simulator_mock([alive_unit])
    player_unit = snapshot_to_mobile_suit(dict(original_snapshot))
    player_unit.side = "PLAYER"
    player_unit.team_id = original_snapshot["team_id"]

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=True,
        player_unit=player_unit,
        enemy_units=[],
    )

    results = list(
        session.exec(select(BattleResult).where(BattleResult.room_id == room.id)).all()
    )
    result = results[0]

    # スナップショットはエントリー時のものと一致する
    assert result.ms_snapshot["name"] == original_snapshot["name"]
    assert result.ms_snapshot["max_hp"] == original_snapshot["max_hp"]


def test_save_battle_results_sets_digest_fields(in_memory_session):
    """戦闘ダイジェスト（Issue #415）が room 経由のバトルでも保存されること.

    バッチ経由（デイリーバトルロイヤル等）のBattleResultはsimulate_battle
    （main.py）とは別経路で生成されるため、digest計算が漏れていた不具合の
    再発防止用リグレッションテスト。player_unit（simulator実行後、current_hp
    が更新された「生きた」オブジェクト）を元にダイジェストが計算されることを
    確認する。
    """
    from sqlmodel import select

    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    snapshot = _make_snapshot("Digest Gundam")
    entry_suit = MobileSuit(
        **{k: v for k, v in snapshot.items() if k in MobileSuit.model_fields}
    )
    snapshot["team_id"] = str(entry_suit.id)

    entry = _make_entry(session, room, "user_digest", snapshot)

    # player_unit はシミュレーション実行後を模して current_hp を更新しておく
    # （entry.mobile_suit_snapshot は常にエントリー時点=満タンHPのまま）
    player_unit = snapshot_to_mobile_suit(dict(snapshot))
    player_unit.side = "PLAYER"
    player_unit.team_id = snapshot["team_id"]
    player_unit.current_hp = 100  # 最大1000に対し10% = 辛勝タグの閾値内

    simulator = _make_simulator_mock([player_unit])

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=True,
        player_unit=player_unit,
        enemy_units=[],
        steps_used=5,
    )

    results = list(
        session.exec(select(BattleResult).where(BattleResult.room_id == room.id)).all()
    )
    assert len(results) == 1
    result = results[0]

    # entry.mobile_suit_snapshot（満タンHP）ではなく player_unit の最終HPを
    # 元にダイジェストが計算されていること
    assert result.digest_text is not None
    assert result.digest_tag == "辛勝"
    assert result.min_hp_percent == 10
    assert result.player_survived is True
    assert result.pilot_ms_name == "Digest Gundam"
    # 結果画面の戦果サマリーもバッチ経由で保存される。
    assert result.part_hit_summary == {"taken": {}, "dealt": {}}
    assert result.weapon_accuracy_summary is not None
    assert result.detection_summary == {"captured": 0, "total": 0}
    assert result.build_diagnosis_stats is not None


def test_save_battle_results_kills_are_per_unit_not_team_wide(in_memory_session):
    """勝利チームの各プレイヤーには自分が撃破した数だけが記録されること.

    以前は _run_simulation が敵陣営全体の撃破数を1つだけ計算し、勝利した
    プレイヤー全員に同じ値がコピーされていた（フィールド全体の撃破数）。
    この回帰テストは、同じ勝利チームの2人のプレイヤーがそれぞれ異なる数の
    敵を撃破した場合に、各自の BattleResult.kills が自分の撃破数のみを
    反映することを確認する。
    """
    from sqlmodel import select

    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts.run_batch import _save_battle_results

    session = in_memory_session
    room = _make_room(session)

    team_id = str(uuid4())

    snapshot_a = _make_snapshot("Ace Gundam")
    snapshot_a["team_id"] = team_id
    entry_a = _make_entry(session, room, "user_ace", snapshot_a)

    snapshot_b = _make_snapshot("Support Gundam")
    snapshot_b["team_id"] = team_id
    entry_b = _make_entry(session, room, "user_support", snapshot_b)

    player_unit_a = snapshot_to_mobile_suit(dict(snapshot_a))
    player_unit_a.side = "PLAYER"
    player_unit_a.team_id = team_id

    player_unit_b = snapshot_to_mobile_suit(dict(snapshot_b))
    player_unit_b.side = "PLAYER"
    player_unit_b.team_id = team_id

    # A が2機、B が0機撃破。両者とも勝利チームに属する。
    enemy_id_1 = uuid4()
    enemy_id_2 = uuid4()
    logs = [
        BattleLog(
            timestamp=0.0,
            actor_id=player_unit_a.id,
            action_type="ATTACK",
            target_id=enemy_id_1,
            message="attack1",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
        BattleLog(
            timestamp=0.1,
            actor_id=enemy_id_1,
            action_type="DESTROYED",
            message="destroyed1",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
        BattleLog(
            timestamp=0.2,
            actor_id=player_unit_a.id,
            action_type="ATTACK",
            target_id=enemy_id_2,
            message="attack2",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
        BattleLog(
            timestamp=0.3,
            actor_id=enemy_id_2,
            action_type="DESTROYED",
            message="destroyed2",
            position_snapshot=Vector3(x=0, y=0, z=0),
        ),
    ]
    simulator = _make_simulator_mock([player_unit_a, player_unit_b], logs=logs)

    _save_battle_results(
        session=session,
        room=room,
        player_entries=[entry_a, entry_b],
        npc_entries=[],
        simulator=simulator,
        primary_player_win=True,
        player_unit=player_unit_a,
        enemy_units=[player_unit_b],
    )

    results = {
        r.user_id: r
        for r in session.exec(
            select(BattleResult).where(BattleResult.room_id == room.id)
        ).all()
    }
    assert results["user_ace"].kills == 2
    assert results["user_support"].kills == 0


def test_save_battle_results_notifies_after_commit(in_memory_session, monkeypatch):
    """通知は、結果をコミットした後に全プレイヤー分を渡して呼ぶこと."""
    from app.services.battle_execution import snapshot_to_mobile_suit
    from scripts import run_batch

    session = in_memory_session
    room = _make_room(session)
    snapshot = _make_snapshot("Hero Gundam")
    entry = _make_entry(session, room, "user_hero", snapshot)
    unit = snapshot_to_mobile_suit(dict(snapshot))
    events: list[str] = []
    commit = session.commit

    def record_commit():
        commit()
        events.append("commit")

    def record_notify(_session, results):
        events.extend(f"notify {r.user_id}" for r in results)

    monkeypatch.setattr(session, "commit", record_commit)
    monkeypatch.setattr(run_batch, "notify_battle_results", record_notify)

    run_batch._save_battle_results(
        session=session,
        room=room,
        player_entries=[entry],
        npc_entries=[],
        simulator=_make_simulator_mock([unit]),
        primary_player_win=True,
        player_unit=unit,
        enemy_units=[],
    )

    assert events[-2:] == ["commit", "notify user_hero"]
