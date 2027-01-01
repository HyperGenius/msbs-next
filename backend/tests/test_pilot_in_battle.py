"""パイロットの能力値とスキルを、定期バトルと作戦に反映するテスト (Issue #877)."""

import uuid
from collections.abc import Generator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.auth import get_current_user
from app.db import get_session
from app.engine.calculator import PilotStats, UnitPilot
from app.engine.simulation import BattleSimulator
from app.models.models import (
    BattleEntry,
    BattleResult,
    BattleRoom,
    Mission,
    MobileSuit,
    Pilot,
    Vector3,
    Weapon,
)
from app.services.drop_service import DropService
from app.services.matching_service import build_npc_entry_snapshot
from app.services.mobile_suit_service import MobileSuitService
from app.services.pilot_snapshot import collect_unit_pilots
from main import app
from scripts import run_batch

USER_ID = "pilot_user"
_STATS = {"sht": 9, "mel": 8, "intel": 7, "ref": 6, "tou": 5, "luk": 4}
_RIFLE = Weapon(
    id="w1", name="Rifle", power=100, range=600, accuracy=50, optimal_range=100.0
)


def _suit(name: str = "Hero", side: str = "PLAYER", x: float = 0.0) -> MobileSuit:
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        position=Vector3(x=x, y=0, z=0),
        weapons=[_RIFLE.model_copy()],
        side=side,
        team_id=name,
    )


def _owned_suit(session: Session, user_id: str = USER_ID) -> MobileSuit:
    suit = _suit(user_id)
    suit.team_id = None
    suit.user_id = user_id
    session.add(suit)
    session.commit()
    session.refresh(suit)
    return suit


def _pilot(session: Session, skills: dict[str, int] | None = None) -> Pilot:
    pilot = Pilot(
        user_id=USER_ID, name="P", skills=skills or {"accuracy_up": 3}, **_STATS
    )
    session.add(pilot)
    session.commit()
    return pilot


@pytest.fixture
def client(session: Session) -> Generator[TestClient, None, None]:
    """テスト用のセッションとユーザーで API を呼ぶクライアント."""
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_current_user] = lambda: USER_ID
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_entry_api_saves_pilot(client: TestClient, session: Session) -> None:
    """エントリーすると能力値とスキルを保存し、機体を選び直すと今の値にする."""
    pilot = _pilot(session)
    body = {"mobile_suit_id": str(_owned_suit(session).id)}

    assert client.post("/api/entries", json=body).status_code == 200
    entry = session.exec(select(BattleEntry)).one()
    assert entry.mobile_suit_snapshot["pilot"] == {
        "stats": _STATS,
        "skills": {"accuracy_up": 3},
    }

    pilot.sht = 20
    session.add(pilot)
    session.commit()
    assert client.post("/api/entries", json=body).status_code == 200
    session.refresh(entry)
    assert entry.mobile_suit_snapshot["pilot"]["stats"]["sht"] == 20


def test_npc_snapshot_has_pilot_only_for_ace(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """エースはマスターの能力値で戦い、永続化NPCは性格ごとの既定値のままにする."""
    suit = _suit("NPC", "ENEMY")
    npc = Pilot(user_id="npc-1", name="N", is_npc=True, level=3)
    assert "pilot" not in build_npc_entry_snapshot(suit, npc)

    suit.is_ace, suit.ace_id = True, "ace_x"
    ace = {"stats": {"sht": 10}, "skills": {"flanking": 3}}
    monkeypatch.setattr(
        "app.services.matching_service.get_ace_pilot_by_id", lambda ace_id: ace
    )
    assert build_npc_entry_snapshot(suit)["pilot"] == ace


def test_collect_unit_pilots_skips_units_without_pilot() -> None:
    """反映前のエントリーは対応表に入れず、能力値が空なら性格の既定値を使わせる."""
    old, new, empty = ({"id": uuid.uuid4()} for _ in range(3))
    new["pilot"] = {"stats": {"sht": 9}, "skills": {"damage_up": 2}}
    empty["pilot"] = {"stats": {}, "skills": {"flanking": 2}}

    assert collect_unit_pilots([old, new, empty]) == {
        str(new["id"]): UnitPilot(PilotStats(sht=9), {"damage_up": 2}),
        str(empty["id"]): UnitPilot(None, {"flanking": 2}),
    }


def test_simulator_uses_pilot_of_each_unit() -> None:
    """同じチームの機体でも、能力値とスキルは自分のパイロットのものだけが効く."""
    hero, ally = _suit("Hero"), _suit("Ally")
    enemy, other = _suit("Enemy", "ENEMY", 100.0), _suit("Other", "ENEMY", 100.0)
    enemy.personality = other.personality = "AGGRESSIVE"
    sim = BattleSimulator(
        hero,
        [ally, enemy, other],
        unit_pilots={
            str(ally.id): UnitPilot(PilotStats(sht=9), {"accuracy_up": 5}),
            str(enemy.id): UnitPilot(None, {"evasion_up": 5, "flanking": 3}),
        },
    )

    def hit(actor: MobileSuit, target: MobileSuit) -> float:
        return sim._skill_hit_bonus(actor, target, _RIFLE, 100.0)

    assert hit(ally, other) == 10.0
    assert hit(hero, other) == 0.0
    assert hit(hero, enemy) == -10.0
    assert hit(ally, enemy) == 0.0
    assert sim.unit_pilot_stats[str(ally.id)] == PilotStats(sht=9)
    assert sim.unit_pilot_stats[str(hero.id)] == PilotStats()
    # 能力値の無いパイロットは、性格ごとの既定値のまま
    assert sim.unit_pilot_stats[str(enemy.id)] == sim.unit_pilot_stats[str(other.id)]
    flanking = {
        u.name: sim.unit_resources[str(u.id)]["flanking_skill_level"]
        for u in (hero, ally, enemy, other)
    }
    assert flanking == {"Hero": 0, "Ally": 0, "Enemy": 3, "Other": 1}


def _run_room(
    session: Session, monkeypatch: pytest.MonkeyPatch, mission_id: int | None
) -> dict[str, UnitPilot]:
    """能力値のあるエントリーと、反映前のエントリーが1件ずつのルームを処理する."""
    _pilot(session)
    room = BattleRoom(
        status="WAITING", scheduled_at=datetime.now(UTC), mission_id=mission_id
    )
    session.add(room)
    session.commit()
    for user_id in (USER_ID, "old_user"):
        suit = _owned_suit(session, user_id)
        snapshot = (
            MobileSuitService.build_entry_snapshot(session, suit, user_id)
            if user_id == USER_ID
            else suit.model_dump()
        )
        session.add(
            BattleEntry(
                user_id=user_id,
                room_id=room.id,
                mobile_suit_id=suit.id,
                mobile_suit_snapshot=snapshot,
            )
        )
    session.commit()
    monkeypatch.setattr(run_batch, "_MAX_SIMULATION_STEPS", 3)
    monkeypatch.setattr(DropService, "roll", lambda *a, **k: [])
    captured: dict[str, Any] = {}
    real = run_batch.run_battle

    def spy(player: MobileSuit, others: list[MobileSuit], *args: Any, **kwargs: Any):  # type: ignore[no-untyped-def]
        names = {str(u.id): u.ace_id or u.name for u in [player, *others]}
        captured.update({names[k]: v for k, v in kwargs["unit_pilots"].items()})
        return real(player, others, *args, **kwargs)

    monkeypatch.setattr(run_batch, "run_battle", spy)
    run_batch._process_room(session, room)
    assert len(session.exec(select(BattleResult)).all()) == 2
    return captured


_HERO = UnitPilot(PilotStats(**_STATS), {"accuracy_up": 3})


def test_battle_royale_uses_pilots(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """バトルロイヤルに能力値とスキルを渡し、反映前のエントリーも処理できる."""
    assert _run_room(session, monkeypatch, None) == {USER_ID: _HERO}


def test_mission_uses_pilots_and_ace(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """作戦には、プレイヤーに加えてエースのマスターの能力値を渡す."""
    session.add(
        Mission(
            id=1,
            name="M",
            enemy_config={"enemies": [{"ace_id": "ace_char_aznable"}]},
            is_active=True,
        )
    )
    session.commit()
    pilots = _run_room(session, monkeypatch, 1)

    ace = pilots.pop("ace_char_aznable")
    assert pilots == {USER_ID: _HERO}
    assert ace.stats is not None and ace.stats.sht > 0
    assert ace.skills.get("flanking", 0) > 0
