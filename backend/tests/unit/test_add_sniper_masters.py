"""スナイパーライフルとジムスナイパーカスタムを追加するスクリプトのテスト."""

import pytest
from sqlmodel import Session, select

from app.models.models import MasterBlueprint, MasterMobileSuit, MasterWeapon
from scripts.maintenance.add_sniper_masters import add_masters

IDS = ["sniper_rifle", "gm_sniper_custom"]


def _add_spray_gun(session: Session) -> None:
    session.add(
        MasterWeapon(
            id="beam_spray_gun",
            name="ビームスプレーガン",
            price=550,
            description="",
            weapon={
                "power": 200,
                "range": 550,
                "accuracy": 80,
                "type": "BEAM",
                "required_beam_generator_lv": 1,
            },
        )
    )
    session.commit()


def test_preview_does_not_write(session: Session) -> None:
    """表示だけのときは、何も追加しない."""
    _add_spray_gun(session)
    assert add_masters(session, apply=False) == IDS
    assert session.get(MasterWeapon, "sniper_rifle") is None
    assert session.get(MasterMobileSuit, "gm_sniper_custom") is None


def test_apply_adds_both_behind_blueprints(session: Session) -> None:
    """武器と機体を追加し、どちらも設計図が必要にする."""
    _add_spray_gun(session)
    add_masters(session, apply=True)

    suit = session.get_one(MasterMobileSuit, "gm_sniper_custom")
    rifle, spray = suit.specs["weapons"]
    assert (rifle["id"], rifle["is_two_handed"]) == ("sniper_rifle", True)
    assert (spray["id"], spray["is_two_handed"]) == ("beam_spray_gun", False)
    blueprints = session.exec(
        select(MasterBlueprint).where(MasterBlueprint.target_id.in_(IDS))  # type: ignore[attr-defined]
    ).all()
    assert {b.target_id: b.is_standard_issue for b in blueprints} == dict.fromkeys(
        IDS, False
    )


def test_apply_keeps_existing_values(session: Session) -> None:
    """登録済みの機体は、調整した値を上書きしない."""
    _add_spray_gun(session)
    add_masters(session, apply=True)
    suit = session.get_one(MasterMobileSuit, "gm_sniper_custom")
    suit.price = 999
    session.add(suit)
    session.commit()

    assert add_masters(session, apply=True) == []
    assert session.get_one(MasterMobileSuit, "gm_sniper_custom").price == 999


def test_missing_sub_weapon_writes_nothing(session: Session) -> None:
    """副武装のマスターが無ければ、武器だけを残さずに止める."""
    with pytest.raises(LookupError):
        add_masters(session, apply=True)
    assert session.get(MasterWeapon, "sniper_rifle") is None
