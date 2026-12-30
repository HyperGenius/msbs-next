"""射程・索敵範囲・最高速度の一括変更（update_engagement_ranges）のテスト."""

from sqlmodel import Session

from app.core.npc_data import NPC_RIFLE_OPTIMAL_RANGE, NPC_SENSOR_RANGE
from app.models.models import (
    AcePilot,
    MasterMobileSuit,
    MasterWeapon,
    MobileSuit,
    Pilot,
    Weapon,
)
from app.services.engagement_range_update_service import (
    ACE_SENSOR_AND_SPEED,
    SUIT_SENSOR_AND_SPEED,
    WEAPON_RANGES,
    update_engagement_ranges,
)


def _suit(user_id: str, weapon: Weapon, master_id: str | None = None) -> MobileSuit:
    return MobileSuit(
        user_id=user_id,
        name="Test Suit",
        max_hp=800,
        current_hp=800,
        armor=50,
        mobility=1.0,
        weapons=[weapon],
        master_mobile_suit_id=master_id,
    )


def _weapon(suit: MobileSuit) -> Weapon:
    raw = suit.weapons[0]
    return Weapon(**raw) if isinstance(raw, dict) else raw


def _setup(session: Session) -> tuple[MobileSuit, MobileSuit]:
    """所有済みのザク II と、自動生成の NPC 機を作る."""
    session.add(Pilot(user_id="npc-range", name="npc", is_npc=True))
    master = session.get(MasterMobileSuit, "zaku_ii")
    assert master is not None
    mg = Weapon(**master.specs["weapons"][0])
    owned = _suit("range_user", mg, "zaku_ii")
    rifle = Weapon(
        id="npc_weapon_a", name="Zaku Machine Gun", power=100, range=400, accuracy=70
    )
    npc = _suit("npc-range", rifle)
    session.add_all([owned, npc])
    session.commit()
    return owned, npc


def test_updates_masters_aces_owned_suits_and_npcs(session: Session) -> None:
    """マスター・エース・所有済みの機体・自動生成の NPC がまとめて変わること."""
    owned, npc = _setup(session)

    update_engagement_ranges(session)
    session.commit()

    mg = session.get(MasterWeapon, "zaku_mg")
    gouf = session.get(MasterMobileSuit, "gouf")
    char = session.get(AcePilot, "ace_char_aznable")
    assert mg is not None and gouf is not None and char is not None
    assert (mg.weapon["range"], mg.weapon["optimal_range"]) == WEAPON_RANGES["zaku_mg"]
    assert (gouf.specs["sensor_range"], gouf.specs["max_speed"]) == (
        SUIT_SENSOR_AND_SPEED["gouf"]
    )
    # 格闘武器の射程は変えない。
    assert gouf.specs["weapons"][0]["range"] == 300
    assert (char.mobile_suit["sensor_range"], char.mobile_suit["max_speed"]) == (
        ACE_SENSOR_AND_SPEED["ace_char_aznable"]
    )

    session.refresh(owned)
    session.refresh(npc)
    assert (owned.sensor_range, owned.max_speed) == SUIT_SENSOR_AND_SPEED["zaku_ii"]
    assert (_weapon(owned).range, _weapon(owned).optimal_range) == (
        WEAPON_RANGES["zaku_mg"]
    )
    assert npc.sensor_range == NPC_SENSOR_RANGE
    assert _weapon(npc).range == 600.0
    assert _weapon(npc).optimal_range == NPC_RIFLE_OPTIMAL_RANGE


def test_second_run_has_no_changes(session: Session) -> None:
    """2 回目は何も変わらず、NPC の射程も重ねて伸びないこと."""
    _setup(session)
    update_engagement_ranges(session)
    session.commit()

    assert not update_engagement_ranges(session).has_changes


def test_rollback_leaves_db_unchanged(session: Session) -> None:
    """差分の表示だけなら DB が変わらないこと."""
    owned, _ = _setup(session)

    report = update_engagement_ranges(session)
    session.rollback()

    assert report.has_changes
    session.refresh(owned)
    assert owned.sensor_range == 500.0
    mg = session.get(MasterWeapon, "zaku_mg")
    assert mg is not None and mg.weapon["range"] == 400
