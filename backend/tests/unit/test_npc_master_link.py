"""自動生成の NPC 機と機体マスターの対応づけのテスト."""

from typing import Any

import pytest
from sqlalchemy import event
from sqlalchemy.orm import attributes
from sqlmodel import Session

from app.models.models import MasterMobileSuit, MobileSuit
from app.services import matching_service
from app.services.matching_service import MatchingService
from app.services.mobile_suit_en_sync_service import TARGET_NPC, sync_mobile_suit_en
from app.services.npc_master_link_service import (
    backfill_npc_master_id,
    load_npc_masters,
)

NPC_USER_ID = "npc-0123456789abcdef"
# en_recovery の 0 は意図した値なので、既定値で補わない
MASTER_VALUES = {
    "max_en": 200,
    "en_recovery": 0,
    "max_speed": 105.0,
    "sensor_range": 700.0,
}


def _values(ms: MobileSuit) -> dict[str, Any]:
    return {name: getattr(ms, name) for name in MASTER_VALUES}


def _create_ms(session: Session, name: str, user_id: str | None, **kwargs: Any) -> Any:
    ms = MobileSuit(user_id=user_id, name=name, max_hp=700, current_hp=700, **kwargs)
    session.add(ms)
    session.commit()
    session.refresh(ms)
    return ms


@pytest.fixture(name="gouf")
def gouf_fixture(session: Session) -> MasterMobileSuit:
    """既定値と違う値を持つ機体マスター."""
    master = session.get(MasterMobileSuit, "gouf")
    assert master is not None
    master.specs = {**master.specs, **MASTER_VALUES}
    attributes.flag_modified(master, "specs")
    session.add(master)
    session.commit()
    session.refresh(master)
    return master


def _fix_npc_name(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    original = matching_service.random.choice
    monkeypatch.setattr(
        matching_service.random,
        "choice",
        lambda seq: name if name in seq else original(seq),
    )


def test_generated_npc_copies_master_values(
    session: Session, gouf: MasterMobileSuit, monkeypatch: pytest.MonkeyPatch
) -> None:
    """機体マスターがあれば ID と4項目をコピーし、HP などはランダムのままにする."""
    _fix_npc_name(monkeypatch, "Gouf")

    npc = MatchingService(session)._create_npc_mobile_suit()

    assert npc.name == "Gouf (NPC)"
    assert npc.master_mobile_suit_id == "gouf"
    assert _values(npc) == MASTER_VALUES
    assert 600 <= npc.max_hp <= 900
    assert {w.name for w in npc.weapons} <= {"Zaku Machine Gun", "Heat Hawk"}


def test_generated_npc_without_master_uses_defaults(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """機体マスターが無い機体名は、既定値で生成する."""
    _fix_npc_name(monkeypatch, "Acguy")

    npc = MatchingService(session)._create_npc_mobile_suit()

    assert npc.name == "Acguy (NPC)"
    assert npc.master_mobile_suit_id is None
    assert _values(npc) == {
        "max_en": 1000,
        "en_recovery": 100,
        "max_speed": 80.0,
        "sensor_range": 750.0,
    }


def test_masters_are_loaded_once_per_matching(session: Session) -> None:
    """何機作っても、機体マスターの読み込みは1回だけ."""
    statements: list[str] = []

    def _record(_conn: Any, _cur: Any, statement: str, *_: Any) -> None:
        statements.append(statement)

    bind = session.get_bind()
    event.listen(bind, "before_cursor_execute", _record)
    try:
        service = MatchingService(session)
        for _ in range(20):
            service._create_npc_mobile_suit()
    finally:
        event.remove(bind, "before_cursor_execute", _record)

    assert len([s for s in statements if "master_mobile_suits" in s]) == 1


def test_load_npc_masters_skips_trainers_and_prefers_first_id(
    session: Session, gouf: MasterMobileSuit
) -> None:
    """練習機は含めず、機体名が重なる複製は ID の順で先の行を使う."""
    clone = MasterMobileSuit(**{**gouf.model_dump(), "id": "gouf_2"})
    session.add(clone)
    session.commit()

    masters = load_npc_masters(session)

    assert masters["Gouf"].id == "gouf"
    assert not any(m.is_trainer for m in masters.values())


def test_backfill_sets_only_id_of_npc_suits(
    session: Session, gouf: MasterMobileSuit
) -> None:
    """NPC 機に ID だけを設定し、プレイヤー機とエース機は変えない."""
    target = _create_ms(session, "Gouf (NPC)", NPC_USER_ID)
    linked = _create_ms(session, "Gouf (NPC)", NPC_USER_ID, master_mobile_suit_id="dom")
    unchanged = [
        _create_ms(session, "Acguy (NPC)", NPC_USER_ID),
        _create_ms(session, "MS-06T Zaku II Trainer (NPC)", NPC_USER_ID),
        _create_ms(session, "Gouf (NPC)", NPC_USER_ID, is_ace=True),
        _create_ms(session, "Gouf (NPC)", None),
        _create_ms(session, "Gouf (NPC)", "player_user"),
    ]
    before = _values(target)

    report = backfill_npc_master_id(session)
    session.commit()

    assert report.updated == {("gouf", "Gouf (NPC)"): 1}
    assert report.unmatched == {
        "Acguy (NPC)": 1,
        "MS-06T Zaku II Trainer (NPC)": 1,
    }
    session.expire_all()
    assert target.master_mobile_suit_id == "gouf"
    assert _values(target) == before
    assert linked.master_mobile_suit_id == "dom"
    assert [ms.master_mobile_suit_id for ms in unchanged] == [None] * 5


def test_backfill_rollback_and_second_run(
    session: Session, gouf: MasterMobileSuit
) -> None:
    """Rollback すれば DB は変わらず、書き込んだ後の2回目は変更が出ない."""
    target = _create_ms(session, "Gouf (NPC)", NPC_USER_ID)

    assert backfill_npc_master_id(session).has_changes
    session.rollback()
    session.refresh(target)
    assert target.master_mobile_suit_id is None

    backfill_npc_master_id(session)
    session.commit()
    assert not backfill_npc_master_id(session).has_changes


def test_backfilled_npc_can_be_synced(session: Session, gouf: MasterMobileSuit) -> None:
    """対応づけた NPC 機は include_npc で機体マスターの値になる."""
    target = _create_ms(session, "Gouf (NPC)", NPC_USER_ID)
    backfill_npc_master_id(session)
    session.commit()

    report = sync_mobile_suit_en(session, ["gouf"], include_npc=True)
    session.commit()

    session.refresh(target)
    assert report.updated_rows[TARGET_NPC] == 1
    assert _values(target) == MASTER_VALUES
