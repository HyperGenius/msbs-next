"""Tests for the matching service."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel import Session, create_engine, select

from app.engine.battle_utils import is_melee_weapon
from app.models.models import (
    BattleEntry,
    BattleRoom,
    MobileSuit,
    Team,
    TeamMember,
    Vector3,
    Weapon,
)
from app.services.matching_service import MatchingService


@pytest.fixture
def in_memory_session():
    """Create an in-memory database session for testing."""
    from app.db import json_serializer

    engine = create_engine("sqlite:///:memory:", json_serializer=json_serializer)

    # Create tables
    from sqlmodel import SQLModel

    SQLModel.metadata.create_all(engine)

    with Session(engine) as session:
        yield session


def create_test_mobile_suit(name: str = "Test Suit") -> MobileSuit:
    """Create a test mobile suit."""
    return MobileSuit(
        name=name,
        max_hp=1000,
        current_hp=1000,
        armor=50,
        mobility=1.5,
        position=Vector3(x=0, y=0, z=0),
        weapons=[
            Weapon(
                id="test_weapon",
                name="Test Weapon",
                power=100,
                range=500,
                accuracy=80,
            )
        ],
        side="PLAYER",
        tactics={"priority": "CLOSEST", "range": "BALANCED"},
        user_id="test_user",
    )


def test_matching_service_initialization(in_memory_session):
    """Test that MatchingService initializes correctly."""
    service = MatchingService(in_memory_session, room_size=8)

    assert service.session == in_memory_session
    assert service.room_size == 8


def test_create_rooms_no_open_rooms(in_memory_session):
    """Test create_rooms when there are no open rooms."""
    service = MatchingService(in_memory_session)

    rooms = service.create_rooms()

    assert len(rooms) == 0


def test_create_rooms_with_entries(in_memory_session):
    """Test create_rooms with player entries."""
    # Create a test room
    room = BattleRoom(
        status="OPEN",
        scheduled_at=datetime.now(UTC) + timedelta(hours=1),
    )
    in_memory_session.add(room)
    in_memory_session.commit()
    in_memory_session.refresh(room)

    # Create test mobile suits
    suit1 = create_test_mobile_suit("Player 1")
    suit2 = create_test_mobile_suit("Player 2")
    snapshot1 = suit1.model_dump()
    snapshot2 = suit2.model_dump()
    in_memory_session.add(suit1)
    in_memory_session.add(suit2)
    in_memory_session.commit()

    # Create entries
    entry1 = BattleEntry(
        user_id="user_1",
        room_id=room.id,
        mobile_suit_id=suit1.id,
        mobile_suit_snapshot=snapshot1,
        is_npc=False,
    )
    entry2 = BattleEntry(
        user_id="user_2",
        room_id=room.id,
        mobile_suit_id=suit2.id,
        mobile_suit_snapshot=snapshot2,
        is_npc=False,
    )
    in_memory_session.add(entry1)
    in_memory_session.add(entry2)
    in_memory_session.commit()

    # Run matching
    service = MatchingService(in_memory_session, room_size=4)
    rooms = service.create_rooms()

    # Verify
    assert len(rooms) == 1
    assert rooms[0].status == "WAITING"

    # Verify NPCs were created
    from sqlmodel import select

    all_entries = in_memory_session.exec(
        select(BattleEntry).where(BattleEntry.room_id == room.id)
    ).all()

    assert len(all_entries) == 4  # 2 players + 2 NPCs
    npc_entries = [e for e in all_entries if e.is_npc]
    assert len(npc_entries) == 2


def test_create_npc_mobile_suit(in_memory_session):
    """Test NPC mobile suit creation."""
    service = MatchingService(in_memory_session)

    npc = service._create_npc_mobile_suit()

    # Verify NPC properties
    assert "NPC" in npc.name
    assert npc.side == "ENEMY"
    assert npc.user_id is None
    assert npc.max_hp > 0
    assert npc.current_hp == npc.max_hp
    assert len(npc.weapons) > 0
    assert npc.tactics is not None


def test_npc_heat_hawk_is_melee_weapon(in_memory_session):
    """自動生成 NPC の Heat Hawk だけが格闘武器になり、最適距離が射程以下になること."""
    service = MatchingService(in_memory_session)

    weapons = [w for _ in range(50) for w in service._create_npc_mobile_suit().weapons]
    heat_hawks = [w for w in weapons if w.name == "Heat Hawk"]
    others = [w for w in weapons if w.name != "Heat Hawk"]

    assert heat_hawks
    assert others
    for weapon in heat_hawks:
        assert is_melee_weapon(weapon)
        assert weapon.weapon_type == "MELEE"
        assert 0 < weapon.optimal_range <= weapon.range
    assert not any(is_melee_weapon(w) for w in others)


def test_create_rooms_with_no_entries(in_memory_session):
    """Test create_rooms when room has no entries."""
    # Create a test room without entries
    room = BattleRoom(
        status="OPEN",
        scheduled_at=datetime.now(UTC) + timedelta(hours=1),
    )
    in_memory_session.add(room)
    in_memory_session.commit()

    # Run matching
    service = MatchingService(in_memory_session)
    rooms = service.create_rooms()

    # Room should not be processed
    assert len(rooms) == 0
    assert room.status == "OPEN"


def test_create_rooms_with_no_entries_past_schedule(in_memory_session):
    """Test create_rooms when room has no entries and scheduled_at is in the past."""
    # Create a test room without entries and scheduled_at in the past
    now = datetime(2026, 10, 1, 14, 0, tzinfo=UTC)
    room = BattleRoom(
        status="OPEN",
        scheduled_at=now - timedelta(hours=2),
    )
    in_memory_session.add(room)
    in_memory_session.commit()
    in_memory_session.refresh(room)

    # Run matching
    service = MatchingService(in_memory_session)
    rooms = service.create_rooms(now=now)

    # Room should not be processed but scheduled_at should be updated
    assert len(rooms) == 0

    # Refresh the room to get updated data
    in_memory_session.refresh(room)

    # Room status should still be OPEN
    assert room.status == "OPEN"

    # scheduled_at should be updated to the next battle time (12:00 UTC)
    # Handle timezone-naive datetime from database
    assert room.scheduled_at.replace(tzinfo=UTC) == datetime(
        2026, 10, 2, 12, 0, tzinfo=UTC
    )


def test_create_rooms_fills_to_capacity(in_memory_session):
    """Test that create_rooms fills room to exact capacity."""
    # Create a test room
    room = BattleRoom(
        status="OPEN",
        scheduled_at=datetime.now(UTC) + timedelta(hours=1),
    )
    in_memory_session.add(room)
    in_memory_session.commit()
    in_memory_session.refresh(room)

    # Create 1 player entry
    suit = create_test_mobile_suit("Player 1")
    snapshot = suit.model_dump()
    in_memory_session.add(suit)
    in_memory_session.commit()

    entry = BattleEntry(
        user_id="user_1",
        room_id=room.id,
        mobile_suit_id=suit.id,
        mobile_suit_snapshot=snapshot,
        is_npc=False,
    )
    in_memory_session.add(entry)
    in_memory_session.commit()

    # Run matching with room size 8
    service = MatchingService(in_memory_session, room_size=8)
    service.create_rooms()

    # Verify
    from sqlmodel import select

    all_entries = in_memory_session.exec(
        select(BattleEntry).where(BattleEntry.room_id == room.id)
    ).all()

    # Should have 1 player + 7 NPCs = 8 total
    assert len(all_entries) == 8
    npc_count = len([e for e in all_entries if e.is_npc])
    assert npc_count == 7


def test_npc_has_valid_attributes(in_memory_session):
    """Test that generated NPCs have valid game attributes."""
    service = MatchingService(in_memory_session)

    npc = service._create_npc_mobile_suit()

    # Check HP is reasonable
    assert 600 <= npc.max_hp <= 900
    assert npc.current_hp == npc.max_hp

    # Check armor is reasonable
    assert 30 <= npc.armor <= 70

    # Check mobility is reasonable
    assert 0.8 <= npc.mobility <= 1.5

    # Check weapons
    assert len(npc.weapons) >= 1
    for weapon in npc.weapons:
        assert weapon.power > 0
        assert weapon.range > 0
        assert weapon.accuracy > 0

    # Check tactics
    assert npc.tactics["priority"] in ["CLOSEST", "WEAKEST", "RANDOM"]
    assert npc.tactics["range"] in ["MELEE", "RANGED", "BALANCED"]


def test_team_members_are_enemies_in_battle_royale(in_memory_session):
    """同じチームのプレイヤーも、バトルロイヤルでは単騎の敵同士になる."""
    team = Team(owner_user_id="user_a", name="Alpha Squad")
    room = BattleRoom(status="OPEN", scheduled_at=datetime.now(UTC))
    in_memory_session.add(team)
    in_memory_session.add(room)
    in_memory_session.flush()
    for user_id in ("user_a", "user_b"):
        in_memory_session.add(
            TeamMember(team_id=team.id, user_id=user_id, is_ready=True)
        )
        suit = create_test_mobile_suit(user_id)
        suit.user_id = user_id
        in_memory_session.add(suit)
        in_memory_session.flush()
        in_memory_session.add(
            BattleEntry(
                user_id=user_id,
                room_id=room.id,
                mobile_suit_id=suit.id,
                mobile_suit_snapshot=suit.model_dump(mode="json"),
                is_npc=False,
            )
        )
    in_memory_session.commit()

    MatchingService(in_memory_session, room_size=4).create_rooms()

    entries = in_memory_session.exec(
        select(BattleEntry).where(BattleEntry.room_id == room.id)
    ).all()
    assert len(entries) == 4
    assert all(e.mobile_suit_snapshot.get("team_id") is None for e in entries)
