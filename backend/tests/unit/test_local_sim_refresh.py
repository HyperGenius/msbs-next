"""ローカルシミュレータの refresh（ロスターの更新）のテスト."""

import uuid
from pathlib import Path

import pytest
from sqlmodel import Session, select

import app.db as app_db
from app.models.models import MasterTheater, MobileSuit, Pilot, Vector3, Weapon
from scripts.simulation.local_sim import __main__ as cli
from scripts.simulation.local_sim import roster as roster_module
from scripts.simulation.local_sim.fetch import FetchOptions, UnitSpec, build_roster
from scripts.simulation.local_sim.refresh import refresh_roster
from scripts.simulation.local_sim.roster import Roster, load_roster, save_roster


@pytest.fixture
def suit_id(session: Session) -> str:
    """プレイヤー機と NPC 機を 1 機ずつ保存し、プレイヤー機の ID を返す."""
    for user_id, is_npc in (("user_a", False), ("npc-1", True)):
        suit = MobileSuit(
            name=f"suit-{user_id}",
            max_hp=800,
            current_hp=800,
            armor=40,
            mobility=1.0,
            position=Vector3(x=0, y=0, z=0),
            weapons=[Weapon(id="w1", name="Rifle", power=100, range=500, accuracy=70)],
            side="ENEMY" if is_npc else "PLAYER",
            user_id=user_id,
        )
        session.add(suit)
        session.flush()
        session.add(
            Pilot(
                user_id=user_id,
                name=user_id,
                is_npc=is_npc,
                active_mobile_suit_id=suit.id,
            )
        )
    session.commit()
    return str(
        session.exec(select(MobileSuit.id).where(MobileSuit.user_id == "user_a")).one()
    )


def _roster(suit_id: str, name: str = "r1", theater: str | None = "solomon") -> Roster:
    options = FetchOptions(
        mobile_suits=[UnitSpec(suit_id, team="A")],
        npc_count=2,
        ace_count=1,
        theater_id=theater,
        minovsky_density=0.7,
    )
    with Session(app_db.engine, autoflush=False) as fetch_session:
        return build_roster(fetch_session, options, name)


def _without_layout(roster: Roster) -> Roster:
    """配置形式が無いころのロスターにする."""
    old = roster.model_copy(deep=True)
    del old.conditions.battlefield["spawn_layout"]
    return old


def _refresh(roster: Roster, include_units: bool = False):
    with Session(app_db.engine, autoflush=False) as fetch_session:
        return refresh_roster(fetch_session, roster, include_units)


@pytest.mark.parametrize(
    ("theater", "layout"),
    [
        (None, "SCATTERED"),
        ("solomon", "SCATTERED"),
        ("southeast_asia_jungle", "CLUSTERED"),
    ],
)
def test_adds_spawn_layout_and_keeps_units(
    suit_id: str, theater: str | None, layout: str
) -> None:
    """戦域の配置形式が入り、参加機体と濃度は変わらないこと."""
    old = _without_layout(_roster(suit_id, theater=theater))

    result = _refresh(old)

    assert result.roster.conditions.battlefield["spawn_layout"] == layout
    assert result.roster.conditions.minovsky_density == 0.7
    assert result.roster.entries == old.entries
    assert result.roster.fetched_at == old.fetched_at
    assert result.condition_changes == [f"battlefield.spawn_layout: なし → {layout}"]


def test_reports_no_change_for_fresh_roster(suit_id: str) -> None:
    """取得したばかりのロスターは、機体を含めても変更なしになること."""
    roster = _roster(suit_id)
    assert not _refresh(roster).changed
    assert not _refresh(roster, include_units=True).changed


def test_keeps_environment_of_roster_without_theater(suit_id: str) -> None:
    """戦域の無いロスターは、元の環境のままにすること."""
    roster = _roster(suit_id, theater=None)
    roster.conditions.environment = "FOREST"
    assert _refresh(roster).roster.conditions.environment == "FOREST"


def test_units_are_reloaded_by_id(session: Session, suit_id: str) -> None:
    """機体の値を読み直し、チーム・機体 ID・取得元を保つこと."""
    old = _roster(suit_id)
    suit = session.get(MobileSuit, uuid.UUID(suit_id))
    assert suit is not None
    suit.max_hp = 1234
    session.add(suit)
    session.commit()

    result = _refresh(old, include_units=True)

    player = result.roster.entries[0]
    assert player.snapshot["max_hp"] == 1234
    assert player.snapshot["team_id"] == "A"
    assert player.snapshot["side"] == "PLAYER"
    assert [(e.source, e.snapshot["id"]) for e in result.roster.entries] == [
        (e.source, e.snapshot["id"]) for e in old.entries
    ]
    assert len(result.unit_changes) == 1
    assert "max_hp" in result.unit_changes[0]
    # 自動生成の NPC だけが元のまま残る。
    assert len(result.kept_units) == 1
    assert not _refresh(old).unit_changes


def test_keeps_unit_missing_from_db(session: Session, suit_id: str) -> None:
    """DB に無くなった機体は、元の値を残して理由を返すこと."""
    old = _roster(suit_id)
    session.delete(session.get(MobileSuit, uuid.UUID(suit_id)))
    session.commit()

    result = _refresh(old, include_units=True)

    assert result.roster.entries[0] == old.entries[0]
    assert any("本番DBに無い" in kept for kept in result.kept_units)


# --- CLI ---


@pytest.fixture
def dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    """ロスターと控えの保存先を一時ディレクトリにする."""
    rosters, backups = tmp_path / "rosters", tmp_path / "roster_backups"
    for name in ("list_roster_names", "roster_path"):
        original = getattr(roster_module, name)
        monkeypatch.setattr(
            cli, name, lambda *a, _f=original: _f(*a, rosters_dir=rosters)
        )
    monkeypatch.setattr(
        cli,
        "backup_roster",
        lambda name: roster_module.backup_roster(name, rosters, backups),
    )
    monkeypatch.setattr(
        cli,
        "save_roster",
        lambda roster, overwrite: save_roster(roster, rosters, overwrite),
    )
    monkeypatch.setattr(cli, "_connect_readonly", lambda: app_db.engine)
    return rosters, backups


def test_cli_refreshes_all_and_continues_after_failure(
    session: Session,
    suit_id: str,
    dirs: tuple[Path, Path],
    capsys: pytest.CaptureFixture[str],
) -> None:
    """1 つ失敗しても残りを更新し、控えを残して 1 を返すこと."""
    rosters, backups = dirs
    good = _without_layout(_roster(suit_id, "good"))
    bad = _without_layout(_roster(suit_id, "bad"))
    bad.conditions.theater_id = "deleted"
    save_roster(good, rosters)
    save_roster(bad, rosters)
    before = {p.name: p.read_bytes() for p in rosters.iterdir()}

    assert cli.main(["refresh", "--all"]) == 1

    refreshed = load_roster(str(rosters / "good.json"))
    assert refreshed.conditions.battlefield["spawn_layout"] == "SCATTERED"
    assert (rosters / "bad.json").read_bytes() == before["bad.json"]
    assert [p.read_bytes() for p in backups.iterdir()] == [before["good.json"]]
    assert "deleted" in capsys.readouterr().err


def test_cli_dry_run_writes_nothing(suit_id: str, dirs: tuple[Path, Path]) -> None:
    """--dry-run では、ロスターも控えも書かないこと."""
    rosters, backups = dirs
    path = save_roster(_without_layout(_roster(suit_id)), rosters)
    before = path.read_bytes()

    assert cli.main(["refresh", "--roster", "r1", "--dry-run"]) == 0

    assert path.read_bytes() == before
    assert not backups.exists()


def test_cli_does_not_write_to_db(
    session: Session, suit_id: str, dirs: tuple[Path, Path]
) -> None:
    """機体を読み直しても、DB の値を変えないこと."""
    save_roster(_without_layout(_roster(suit_id)), dirs[0])
    npc = session.exec(select(MobileSuit).where(MobileSuit.user_id == "npc-1")).one()
    npc.current_hp = 10
    session.add(npc)
    session.commit()

    assert cli.main(["refresh", "--roster", "r1", "--units"]) == 0

    session.expire_all()
    npc = session.exec(select(MobileSuit).where(MobileSuit.user_id == "npc-1")).one()
    assert npc.current_hp == 10
    assert session.get(MasterTheater, "solomon") is not None
