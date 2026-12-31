"""NPC だけに出ていた 4 機を機体マスターに追加するスクリプトのテスト."""

import pytest
from sqlmodel import Session, select

from app.models.models import MasterBlueprint, MasterMobileSuit, MasterWeapon
from app.services import matching_service
from app.services.matching_service import MatchingService
from scripts.maintenance.add_npc_mobile_suit_masters import add_masters

IDS = ["rick_dom", "acguy", "z_gok", "gyan"]


@pytest.fixture(autouse=True)
def spray_gun_fixture(session: Session) -> None:
    """テスト用データに無い、ズゴックの初期装備を足す."""
    session.add(
        MasterWeapon(
            id="beam_spray_gun",
            name="ビームスプレーガン",
            price=500,
            description="",
            weapon={
                "id": "beam_spray_gun",
                "name": "ビームスプレーガン",
                "power": 200,
                "range": 550,
                "accuracy": 65,
                "type": "BEAM",
                "required_beam_generator_lv": 1,
            },
        )
    )
    session.commit()


def test_preview_does_not_write(session: Session) -> None:
    """表示だけのときは、何も追加しない."""
    assert add_masters(session, apply=False) == IDS
    assert all(session.get(MasterMobileSuit, i) is None for i in IDS)


def test_apply_adds_all_with_blueprint_settings(session: Session) -> None:
    """4 機を追加し、アッガイだけ標準配備にする."""
    add_masters(session, apply=True)

    blueprints = session.exec(
        select(MasterBlueprint).where(MasterBlueprint.target_id.in_(IDS))  # type: ignore[attr-defined]
    ).all()
    standard = {b.target_id: b.is_standard_issue for b in blueprints}
    assert standard == {"rick_dom": False, "acguy": True, "z_gok": False, "gyan": False}


def test_apply_keeps_existing_values(session: Session) -> None:
    """登録済みの機体は、調整した値を上書きしない."""
    add_masters(session, apply=True)
    acguy = session.get_one(MasterMobileSuit, "acguy")
    acguy.price = 999
    session.add(acguy)
    session.commit()

    assert add_masters(session, apply=True) == []
    assert session.get_one(MasterMobileSuit, "acguy").price == 999


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Rick Dom", ("rick_dom", 350, 10, 95.0, 750.0)),
        ("Acguy", ("acguy", 250, 0, 78.0, 700.0)),
        ("Z'Gok", ("z_gok", 600, 10, 88.0, 750.0)),
        ("Gyan", ("gyan", 700, 15, 95.0, 800.0)),
    ],
)
def test_generated_npc_uses_added_master(
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
    name: str,
    expected: tuple[str, int, int, float, float],
) -> None:
    """追加した機体名の NPC は、機体マスターの ID と性能を持つ."""
    add_masters(session, apply=True)
    original = matching_service.random.choice
    monkeypatch.setattr(
        matching_service.random,
        "choice",
        lambda seq: name if name in seq else original(seq),
    )

    npc = MatchingService(session)._create_npc_mobile_suit()

    assert (
        npc.master_mobile_suit_id,
        npc.max_en,
        npc.en_recovery,
        npc.max_speed,
        npc.sensor_range,
    ) == expected
