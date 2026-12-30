"""ローカルシミュレータの run（ロスターからの実行と世代管理）のテスト."""

import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlmodel import Session

import app
import app.db as app_db
from app.core import gamedata
from app.core.gamedata import get_ace_pilots
from app.engine.rng import new_numpy_rng
from scripts.master_data import FIXTURE_DIR, read_master_dir
from scripts.simulation.local_sim import run as local_run
from scripts.simulation.local_sim.analysis import REPORT_FILE
from scripts.simulation.local_sim.fetch import FetchOptions, UnitSpec, build_roster
from scripts.simulation.local_sim.generations import (
    MANIFEST_FILE,
    ROSTER_FILE,
    BattleRecord,
    find_generation,
    list_generations,
    read_manifest,
    set_pinned,
)
from scripts.simulation.local_sim.roster import Roster, load_roster, save_roster
from scripts.simulation.local_sim.run import (
    OfflineDatabaseError,
    RunOptions,
    player_entry_index,
    run_generation,
)
from tests.unit.test_local_sim_fetch import _npc, _player

# ログの一致を確かめるには決着前でも十分なため、短く打ち切って時間を抑える。
_SHORT_STEPS = 150
_BASE_TIME = datetime(2026, 10, 5, 21, 30, 0).astimezone()


@pytest.fixture(name="roster_path")
def roster_path_fixture(session: Session, tmp_path: Path) -> Path:
    """プレイヤー1機・NPC・エース・戦域入りのロスターを保存する."""
    player = _player(session, "user_a")
    _npc(session, "npc-1")
    with Session(app_db.engine, autoflush=False) as fetch_session:
        roster = build_roster(
            fetch_session,
            FetchOptions(
                pilots=[UnitSpec(str(player.id))],
                npc_count=2,
                ace_count=1,
                theater_id="solomon",
            ),
            "run_test",
        )
    return save_roster(roster, rosters_dir=tmp_path / "rosters")


@pytest.fixture(name="generations_dir")
def generations_dir_fixture(tmp_path: Path) -> Path:
    """世代の保存先."""
    return tmp_path / "generations"


@pytest.fixture(name="offline")
def offline_fixture(monkeypatch: pytest.MonkeyPatch) -> None:
    """`app.db` を参照するとエラーになるようにする（CLI の forbid_database() と同じ状態）."""
    stub = local_run._OfflineDatabaseModule("app.db")
    monkeypatch.setitem(sys.modules, "app.db", stub)
    monkeypatch.setattr(app, "db", stub)


def _run(
    roster_path: Path,
    generations_dir: Path,
    minutes: int = 0,
    **kwargs,
) -> local_run.RunResult:
    options = RunOptions(**({"max_steps": _SHORT_STEPS} | kwargs))
    return run_generation(
        load_roster(str(roster_path)),
        roster_path,
        options,
        generations_dir=generations_dir,
        now=_BASE_TIME + timedelta(minutes=minutes),
    )


def _battle(generation_dir: Path, index: int) -> BattleRecord:
    return BattleRecord.model_validate_json(
        (generation_dir / f"battle_{index:03d}.json").read_text(encoding="utf-8")
    )


# --- 実行と再現性 ---


def test_run_saves_generation_files(
    roster_path: Path, generations_dir: Path, offline: None
) -> None:
    """DB を使わずに実行し、manifest・ロスターのコピー・戦闘ごとの結果を保存すること."""
    result = _run(roster_path, generations_dir, rounds=2, seed=611, label="before")

    assert result.path == generations_dir / "20261005-213000_before"
    assert sorted(p.name for p in result.path.iterdir()) == [
        "battle_001.json",
        "battle_002.json",
        MANIFEST_FILE,
        REPORT_FILE,
        ROSTER_FILE,
    ]
    assert (result.path / ROSTER_FILE).read_bytes() == roster_path.read_bytes()

    manifest = read_manifest(result.path)
    assert manifest == result.manifest
    assert manifest.label == "before"
    assert manifest.roster_name == "run_test"
    assert manifest.seed == 611
    assert manifest.rounds == 2
    assert manifest.max_steps == _SHORT_STEPS
    assert manifest.git.commit
    assert len(manifest.fuzzy_rules_hash) == 64
    assert manifest.theater_id == "solomon"
    assert [b.seed for b in manifest.battles] == [611, 612]
    assert manifest.summary.battles == 2
    assert manifest.summary.wins + manifest.summary.losses == 2

    battle = _battle(result.path, 1)
    assert battle.theater_name == "ソロモン宙域"
    assert battle.environment_name == "宇宙"
    assert battle.viewer_preset == "SPACE"
    assert battle.player_info["name"] == "Zaku II"
    assert len(battle.enemies_info) == 3
    assert len(battle.map_bounds) == 2
    assert battle.steps_used <= _SHORT_STEPS
    # strip_debug_fields() を通さないため、デバッグ項目が残る。
    assert battle.logs
    assert all("fuzzy_scores" in log for log in battle.logs)
    # 結果画面の戦果サマリーは本番の BattleResult と同じ項目を持つ。
    assert battle.part_hit_summary is not None
    assert battle.weapon_accuracy_summary is not None
    assert battle.detection_summary is not None
    assert battle.detection_summary["total"] == 3
    assert battle.build_diagnosis_stats is not None
    assert battle.build_findings is not None


def test_same_seed_reproduces_same_logs(
    roster_path: Path, generations_dir: Path
) -> None:
    """同じロスター・同じシードなら、全戦闘のファイルが一致すること."""
    first = _run(roster_path, generations_dir, rounds=2, seed=611, label="a")
    second = _run(
        roster_path, generations_dir, minutes=1, rounds=2, seed=611, label="b"
    )

    for name in ("battle_001.json", "battle_002.json"):
        assert (first.path / name).read_bytes() == (second.path / name).read_bytes()


def test_each_battle_depends_only_on_its_seed(
    roster_path: Path, generations_dir: Path
) -> None:
    """N 戦目は、前の戦闘に関係なく seed + N - 1 だけで決まること."""
    two_rounds = _run(roster_path, generations_dir, rounds=2, seed=611, label="a")
    single = _run(roster_path, generations_dir, minutes=1, seed=612, label="b")

    assert _battle(two_rounds.path, 2).logs == _battle(single.path, 1).logs


def test_parallel_run_matches_sequential_run(
    roster_path: Path, generations_dir: Path
) -> None:
    """並列に実行しても、全戦闘のファイルとレポートが逐次実行と一致すること."""
    sequential = _run(roster_path, generations_dir, rounds=3, seed=611, label="a")
    parallel = _run(
        roster_path,
        generations_dir,
        minutes=1,
        rounds=3,
        seed=611,
        label="b",
        workers=2,
    )

    for name in ("battle_001.json", "battle_002.json", "battle_003.json"):
        assert (sequential.path / name).read_bytes() == (
            parallel.path / name
        ).read_bytes()
    assert [b.seed for b in parallel.manifest.battles] == [611, 612, 613]
    assert parallel.manifest.summary == sequential.manifest.summary
    assert gamedata._static_ace_pilots is None


def test_parallel_run_failure_leaves_no_generation(
    roster_path: Path, generations_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """ワーカーの戦闘が例外で落ちても、書きかけの世代を残さないこと."""
    from scripts.simulation.local_sim import run_worker

    def fail(*_args, **_kwargs) -> BattleRecord:
        raise RuntimeError("worker failed")

    class _InlinePool:
        """ワーカーを立てず、同じプロセスで失敗を再現する."""

        def __init__(self, **_kwargs) -> None:
            pass

        def submit(self, fn, *args):
            from concurrent.futures import Future

            future: Future = Future()
            future.set_exception(RuntimeError("worker failed"))
            return future

        def shutdown(self, **_kwargs) -> None:
            pass

    monkeypatch.setattr(local_run, "ProcessPoolExecutor", _InlinePool)
    monkeypatch.setattr(run_worker, "run_battle_task", fail)
    with pytest.raises(RuntimeError, match="worker failed"):
        _run(roster_path, generations_dir, rounds=2, seed=1, workers=2)

    assert list(generations_dir.iterdir()) == []
    assert gamedata._static_ace_pilots is None


def test_shutdown_pool_stops_running_workers() -> None:
    """中止時に、実行中の戦闘を待たずにワーカーを止めること（shutdown が内部のワーカー一覧を消すため）."""
    import signal
    import time

    def exit_on_sigterm(*_args: object) -> None:
        raise SystemExit(1)

    # CLI と同じく親に SIGTERM ハンドラがある状態にする（ワーカーが引き継ぐと止まらない）。
    previous = signal.signal(signal.SIGTERM, exit_on_sigterm)
    pool = local_run._new_pool(2)
    pool.submit(time.sleep, 60)
    pool.submit(time.sleep, 60)
    time.sleep(1)  # ワーカーが起動して sleep に入るのを待つ
    processes = list(pool._processes.values())  # type: ignore[attr-defined]
    assert len(processes) == 2

    try:
        local_run._shutdown_pool(pool)

        # プールの管理スレッドも同じプロセスを回収するため、`is_alive()` は一瞬だけ
        # 誤って True になる。終了コードが確定するまで待つ。
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline and any(
            p.exitcode is None for p in processes
        ):
            time.sleep(0.05)
        assert [p.exitcode for p in processes] == [-signal.SIGTERM] * 2
    finally:
        signal.signal(signal.SIGTERM, previous)


def test_different_seed_changes_logs(roster_path: Path, generations_dir: Path) -> None:
    """シードを変えるとログが変わること."""
    a = _run(roster_path, generations_dir, seed=1, label="a")
    b = _run(roster_path, generations_dir, minutes=1, seed=2, label="b")

    assert _battle(a.path, 1).logs != _battle(b.path, 1).logs


@pytest.fixture(name="mission_roster_path")
def mission_roster_path_fixture(session: Session, tmp_path: Path) -> Path:
    """プレイヤー2機と撤退支援の作戦（リポジトリの定義）のロスターを保存する."""
    p1 = _player(session, "user_a")
    p2 = _player(session, "user_b", suit_name="Gouf")
    with Session(app_db.engine, autoflush=False) as fetch_session:
        roster = build_roster(
            fetch_session,
            FetchOptions(
                pilots=[UnitSpec(str(p1.id)), UnitSpec(str(p2.id))],
                mission_builder="retreat_support",
            ),
            "mission_test",
        )
    return save_roster(roster, rosters_dir=tmp_path / "rosters")


def test_mission_roster_runs_mission_battle(
    mission_roster_path: Path, generations_dir: Path, offline: None
) -> None:
    """作戦のロスターは、作戦マスターの友軍・敵機・撤退ポイント・ロールで戦い、作戦の結果を保存すること."""
    result = _run(mission_roster_path, generations_dir, rounds=2, seed=611)

    manifest = result.manifest
    assert (manifest.mission_id, manifest.mission_name) == (4, "撤退支援")
    for index in (1, 2):
        battle = _battle(result.path, index)
        assert (battle.mission_id, battle.mission_name) == (4, "撤退支援")
        # 2機目のプレイヤー・撤退機3機・護衛3機・敵機4機。
        assert len(battle.enemies_info) == 11
        sides = [u["side"] for u in battle.enemies_info]
        assert sides.count("PLAYER") == 7
        assert sides.count("ENEMY") == 4
        player_team = battle.player_info["team_id"] or battle.enemies_info[0]["team_id"]
        assert {u["team_id"] for u in battle.enemies_info if u["side"] == "PLAYER"} == {
            player_team
        }
        assert battle.objective_status in ("SUCCESS", "FAILURE", "DRAW")
        assert (
            battle.win_loss
            == {"SUCCESS": "WIN", "FAILURE": "LOSE", "DRAW": "DRAW"}[
                battle.objective_status
            ]
        )
        assert battle.objective_required == 2
        detail = battle.objective_detail
        assert detail is not None
        assert detail["total"] == 3
        [retreat_point] = detail["retreat_points"]
        assert retreat_point["team_id"] == player_team
        unit_ids = {u["id"] for u in battle.enemies_info}
        assert set(detail["unit_roles"]) <= unit_ids
        assert sorted(detail["unit_roles"].values()) == [
            "SNIPER",
            "SNIPER",
            "SNIPER",
            "VANGUARD",
            "VANGUARD",
            "VANGUARD",
            "VANGUARD",
            "WITHDRAW",
            "WITHDRAW",
            "WITHDRAW",
        ]

    # 友軍・敵機の ID は戦闘をまたいで同じ。機体ごとの集計が戦闘の数だけ分かれない。
    assert {u["id"] for u in _battle(result.path, 1).enemies_info} == {
        u["id"] for u in _battle(result.path, 2).enemies_info
    }
    report = json.loads((result.path / REPORT_FILE).read_text(encoding="utf-8"))
    assert len(report["units"]) == 12
    assert all(u["battles"] == 2 for u in report["units"])
    assert report["objective"]["battles"] == 2
    assert report["objective"]["mission_name"] == "撤退支援"


def test_mission_roster_same_seed_reproduces_same_logs(
    mission_roster_path: Path, generations_dir: Path
) -> None:
    """作戦のロスターでも、同じシードなら戦闘のファイルが一致すること."""
    first = _run(mission_roster_path, generations_dir, seed=611, label="a")
    second = _run(mission_roster_path, generations_dir, minutes=1, seed=611, label="b")

    name = "battle_001.json"
    assert (first.path / name).read_bytes() == (second.path / name).read_bytes()


def test_mission_master_edited_in_roster_is_used(
    mission_roster_path: Path, generations_dir: Path
) -> None:
    """ロスターの作戦マスターを手で編集すると、その内容で戦うこと."""
    data = json.loads(mission_roster_path.read_text(encoding="utf-8"))
    enemies = data["mission"]["master"]["enemy_config"]["enemies"]
    data["mission"]["master"]["enemy_config"]["enemies"] = enemies[:1]
    data["mission"]["master"]["allies_config"] = []
    data["mission"]["master"]["objective"] = None
    mission_roster_path.write_text(json.dumps(data), encoding="utf-8")

    result = _run(mission_roster_path, generations_dir, seed=611, max_steps=1)

    battle = _battle(result.path, 1)
    assert len(battle.enemies_info) == 2
    # 殲滅目標は友軍を数えず、撤退ポイントとロールだけを objective_detail に入れる。
    assert battle.objective_required == 0
    assert battle.objective_detail is not None
    assert "total" not in battle.objective_detail
    assert battle.objective_detail["unit_roles"] == {
        battle.enemies_info[1]["id"]: "VANGUARD"
    }


def test_mission_roster_uses_masters_saved_in_roster(
    mission_roster_path: Path, generations_dir: Path, offline: None
) -> None:
    """作戦の機体は、DB ではなくロスターに保存した機体マスターとエースから作ること."""
    data = json.loads(mission_roster_path.read_text(encoding="utf-8"))
    zaku = next(m for m in data["master_mobile_suits"] if m["id"] == "zaku_ii")
    zaku["specs"]["max_hp"] = 4321
    data["mission"]["master"]["enemy_config"]["enemies"] = [
        {"master_mobile_suit_id": "zaku_ii", "name": "改造ザク"},
        {"ace_id": "ace_char_aznable"},
    ]
    ace = next(
        a
        for a in read_master_dir(FIXTURE_DIR)["ace_pilots"]
        if a["id"] == "ace_char_aznable"
    )
    data["ace_pilots"] = [ace]
    mission_roster_path.write_text(json.dumps(data), encoding="utf-8")

    result = _run(mission_roster_path, generations_dir, seed=611, max_steps=1)

    units = {u["name"]: u for u in _battle(result.path, 1).enemies_info}
    assert units["改造ザク"]["max_hp"] == 4321
    ace_unit = units[ace["mobile_suit"]["name"]]
    assert ace_unit["is_ace"] is True
    assert ace_unit["pilot_name"] == ace["pilot_name"]


def test_roster_without_mission_has_no_objective_fields(
    roster_path: Path, generations_dir: Path
) -> None:
    """作戦の無いロスターは、作戦の結果を持たず WIN / LOSE で判定すること."""
    result = _run(roster_path, generations_dir, seed=611)

    battle = _battle(result.path, 1)
    assert battle.win_loss in ("WIN", "LOSE")
    assert battle.mission_id is None
    assert battle.objective_status is None
    assert battle.objective_detail is None
    assert result.manifest.mission_name is None


def test_seed_is_chosen_and_recorded_when_omitted(
    roster_path: Path, generations_dir: Path
) -> None:
    """シードを省略すると、決めたシードを manifest に記録すること."""
    result = _run(roster_path, generations_dir, max_steps=1)

    assert result.manifest.seed >= 0
    assert result.manifest.battles[0].seed == result.manifest.seed
    # ラベルを省略するとロスター名になる。
    assert result.manifest.label == "run_test"


def test_run_restores_global_state(roster_path: Path, generations_dir: Path) -> None:
    """実行後は、エースのデータを DB から読み、numpy の乱数を固定しない状態に戻すこと."""
    _run(roster_path, generations_dir, seed=611, max_steps=1)

    assert gamedata._static_ace_pilots is None
    assert new_numpy_rng().random() != new_numpy_rng().random()


def test_offline_guard_rejects_database_access(offline: None) -> None:
    """ロスターのエースを渡さなければ、DB を読もうとしてエラーになること."""
    with pytest.raises(OfflineDatabaseError):
        get_ace_pilots()


def test_failed_run_leaves_no_generation(
    roster_path: Path, generations_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """途中で失敗した世代は残さないこと."""

    def fail(*_args, **_kwargs) -> BattleRecord:
        raise RuntimeError("boom")

    monkeypatch.setattr(local_run, "run_one_battle", fail)
    with pytest.raises(RuntimeError):
        _run(roster_path, generations_dir, seed=1)

    assert list(generations_dir.iterdir()) == []
    assert gamedata._static_ace_pilots is None


def test_invalid_roster_leaves_no_state(
    roster_path: Path, generations_dir: Path
) -> None:
    """手で壊したロスターでも、エースの参照を DB に戻し、世代を残さないこと."""
    data = json.loads(roster_path.read_text(encoding="utf-8"))
    data["conditions"]["battlefield"]["obstacles"] = "broken"
    roster_path.write_text(json.dumps(data), encoding="utf-8")

    with pytest.raises(ValidationError):
        _run(roster_path, generations_dir, seed=1)

    assert gamedata._static_ace_pilots is None
    assert not generations_dir.exists() or list(generations_dir.iterdir()) == []


@pytest.mark.parametrize(
    ("options", "message"),
    [
        ({"rounds": 0}, "--rounds"),
        ({"max_steps": 0}, "--steps"),
        ({"workers": 0}, "--workers"),
        ({"label": "../escape"}, "ラベル"),
    ],
)
def test_run_rejects_invalid_options(
    roster_path: Path, generations_dir: Path, options: dict, message: str
) -> None:
    """戦闘数・最大ステップ数・ラベルが不正なら ValueError にすること."""
    with pytest.raises(ValueError, match=message):
        _run(roster_path, generations_dir, **options)


def test_player_is_first_non_npc_entry(roster_path: Path) -> None:
    """プレイヤーの機体の先頭で判定し、全機が NPC なら先頭の機体にすること."""
    roster = load_roster(str(roster_path))
    npc_first = roster.model_copy(
        update={"entries": [roster.entries[1], roster.entries[0]]}
    )
    assert player_entry_index(npc_first) == 1

    all_npc = Roster.model_validate(
        roster.model_dump()
        | {"entries": [e.model_dump() | {"is_npc": True} for e in roster.entries]}
    )
    assert player_entry_index(all_npc) == 0


# --- 世代管理 ---


def test_sixth_run_removes_oldest_unpinned_generation(
    roster_path: Path, generations_dir: Path
) -> None:
    """6回目の実行で一番古い世代を消し、ピン留めした世代は残すこと."""
    pinned = _run(
        roster_path, generations_dir, label="pinned", pinned=True, max_steps=1
    )
    results = [
        _run(roster_path, generations_dir, minutes=i, label=f"g{i}", max_steps=1)
        for i in range(1, 6)
    ]
    assert all(r.removed == [] for r in results)

    sixth = _run(roster_path, generations_dir, minutes=6, label="g6", max_steps=1)

    assert sixth.removed == [results[0].path]
    remaining = [path.name for path, _ in list_generations(generations_dir)]
    assert remaining == [
        pinned.path.name,
        *(r.path.name for r in results[1:]),
        sixth.path.name,
    ]


def test_unpinned_generation_is_removed_on_next_run(
    roster_path: Path, generations_dir: Path
) -> None:
    """ピン留めを外した世代は、次の実行で5世代を超えれば消えること."""
    first = _run(roster_path, generations_dir, label="first", max_steps=1)
    set_pinned("first", True, generations_dir)
    for i in range(1, 6):
        _run(roster_path, generations_dir, minutes=i, label=f"g{i}", max_steps=1)
    assert first.path.exists()

    set_pinned("first", False, generations_dir)
    _run(roster_path, generations_dir, minutes=6, label="g6", max_steps=1)

    assert not first.path.exists()
    assert len(list_generations(generations_dir)) == 5


def test_same_second_runs_get_distinct_directories(
    roster_path: Path, generations_dir: Path
) -> None:
    """同じ秒・同じラベルで実行しても、別の世代として保存すること."""
    a = _run(roster_path, generations_dir, label="x", max_steps=1)
    b = _run(roster_path, generations_dir, label="x", max_steps=1)

    assert a.path.name == "20261005-213000_x"
    assert b.path.name == "20261005-213000_x-2"


def test_find_generation_by_id_prefix_or_label(
    roster_path: Path, generations_dir: Path
) -> None:
    """世代ID・前方一致・ラベルで選べ、複数該当すればエラーにすること."""
    a = _run(roster_path, generations_dir, label="before", max_steps=1)
    _run(roster_path, generations_dir, minutes=1, label="after", max_steps=1)

    assert find_generation(a.path.name, generations_dir)[0] == a.path
    assert find_generation("20261005-2130", generations_dir)[0] == a.path
    assert find_generation("before", generations_dir)[0] == a.path
    with pytest.raises(ValueError, match="複数"):
        find_generation("20261005-", generations_dir)
    with pytest.raises(ValueError, match="見つかりません"):
        find_generation("nothing", generations_dir)


def test_pin_and_unpin_update_manifest(
    roster_path: Path, generations_dir: Path
) -> None:
    """Pin / unpin で manifest のピン留め状態を書き換えること."""
    result = _run(roster_path, generations_dir, label="g", max_steps=1)

    set_pinned("g", True, generations_dir)
    assert read_manifest(result.path).pinned is True
    set_pinned("g", False, generations_dir)
    assert read_manifest(result.path).pinned is False


def test_sigterm_during_run_leaves_no_generation(
    roster_path: Path, generations_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """SIGTERM（Admin Tool の中止）を受けても、書きかけの世代を残さないこと."""
    from scripts.simulation.local_sim.__main__ import (
        SIGTERM_EXIT_CODE,
        _raise_on_sigterm,
    )

    def terminate(*_args, **_kwargs) -> BattleRecord:
        _raise_on_sigterm(15, None)
        raise AssertionError("unreachable")

    monkeypatch.setattr(local_run, "run_one_battle", terminate)
    with pytest.raises(SystemExit) as exc_info:
        _run(roster_path, generations_dir, seed=1)

    assert exc_info.value.code == SIGTERM_EXIT_CODE
    assert list(generations_dir.iterdir()) == []
    assert gamedata._static_ace_pilots is None
