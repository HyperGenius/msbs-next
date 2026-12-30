"""保存済みのロスターを、本番DBの最新の値で更新する.

このモジュールは `app` を import する。本番DBに接続するときは、
import する前に `readonly_db.use_readonly_database()` を呼ぶこと。
"""

import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlmodel import Session

from app.core.gamedata import get_ace_pilots
from app.models.models import MobileSuit
from scripts.simulation.local_sim.fetch import (
    RosterBuilder,
    UnitSpec,
    load_mission_references,
    resolve_conditions,
)
from scripts.simulation.local_sim.roster import (
    ROSTER_SCHEMA_VERSION,
    Roster,
    RosterEntry,
)

# 作り直すたびに無作為に決まるため、値の変更として数えない。
_RANDOM_SNAPSHOT_KEYS = {"position"}


@dataclass
class RefreshResult:
    """更新後のロスターと、変わった内容."""

    roster: Roster
    condition_changes: list[str] = field(default_factory=list)
    unit_changes: list[str] = field(default_factory=list)
    kept_units: list[str] = field(default_factory=list)
    """更新できず、元の値を残した機体と理由。"""
    masters_changed: bool = False

    @property
    def changed(self) -> bool:
        """保存する変更があるか."""
        return bool(self.condition_changes or self.unit_changes or self.masters_changed)


def refresh_roster(
    session: Session, roster: Roster, include_units: bool = False
) -> RefreshResult:
    """戦域の条件を読み直す。`include_units` なら機体とエースも読み直す.

    作戦の定義は、手で編集して試す対象なので変えない。

    Raises:
        ValueError: 戦域、環境タイプ、作戦の参照先がマスターに無い場合
    """
    old = roster.conditions
    conditions = resolve_conditions(
        session,
        old.theater_id,
        old.minovsky_density,
        environment=old.environment if old.theater_id is None else None,
    )
    result = RefreshResult(
        roster=roster.model_copy(update={"conditions": conditions}),
        condition_changes=list(
            _diff(old.model_dump(mode="json"), conditions.model_dump(mode="json"))
        ),
    )
    if include_units:
        _refresh_units(session, result)
    return result


def _refresh_units(session: Session, result: RefreshResult) -> None:
    roster = result.roster
    entries: list[RosterEntry] = []
    aces = {ace["id"]: ace for ace in roster.ace_pilots}
    for entry in roster.entries:
        label = f"{entry.snapshot.get('name')} ({entry.source.pilot_name or '-'})"
        fresh, ace_masters, reason = _reload_entry(session, entry)
        if fresh is None:
            result.kept_units.append(f"{label}: {reason}")
            entries.append(entry)
            continue
        aces.update({ace["id"]: ace for ace in ace_masters})
        names = _changed_keys(entry.snapshot, fresh.snapshot)
        if names:
            result.unit_changes.append(f"{label}: {', '.join(names)}")
            entries.append(fresh)
        else:
            entries.append(entry)

    masters = roster.master_mobile_suits
    if roster.mission is not None:
        references = load_mission_references(session, roster.mission)
        masters = references.master_mobile_suits
        aces.update({ace["id"]: ace for ace in references.ace_pilots})
    ace_pilots = list(aces.values())
    result.masters_changed = (
        masters != roster.master_mobile_suits or ace_pilots != roster.ace_pilots
    )
    result.roster = roster.model_copy(
        update={
            "schema_version": ROSTER_SCHEMA_VERSION,
            "fetched_at": datetime.now(UTC),
            "entries": entries,
            "ace_pilots": ace_pilots,
            "master_mobile_suits": masters,
        }
    )


def _reload_entry(
    session: Session, entry: RosterEntry
) -> tuple[RosterEntry | None, list[dict], str]:
    """1 機を読み直し、(機体, エースのマスター, 読み直せない理由) を返す."""
    source = entry.source
    builder = RosterBuilder(session)
    if source.kind == "generated_npc":
        return None, [], "自動生成の NPC のため、本番DBに無い"
    if source.kind == "ace":
        if source.ace_id not in {ace["id"] for ace in get_ace_pilots()}:
            return None, [], "エースがマスターに無い"
        builder.add_aces(0, [source.ace_id])
    else:
        if session.get(MobileSuit, uuid.UUID(source.mobile_suit_id)) is None:
            return None, [], "機体が本番DBに無い"
        builder.add_mobile_suit(UnitSpec(source.mobile_suit_id))

    fresh = builder.entries[0]
    # 機体ID は世代の比較で同じ機体を対応させるために使う。エースは作るたびに変わる。
    snapshot = fresh.snapshot | {
        key: entry.snapshot[key]
        for key in ("id", "team_id", "side")
        if key in entry.snapshot
    }
    fresh_source = fresh.source.model_copy(
        update={"kind": source.kind, "mobile_suit_id": source.mobile_suit_id}
    )
    return (
        fresh.model_copy(update={"snapshot": snapshot, "source": fresh_source}),
        builder.ace_pilots,
        "",
    )


def _changed_keys(old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    return sorted(
        key
        for key in (old.keys() | new.keys()) - _RANDOM_SNAPSHOT_KEYS
        if old.get(key) != new.get(key)
    )


def _diff(old: Any, new: Any, path: str = "") -> Iterator[str]:
    """変わった項目を `項目: 前 → 後` の形で返す."""
    if isinstance(old, dict) and isinstance(new, dict):
        for key in [*old, *(k for k in new if k not in old)]:
            yield from _diff(
                old.get(key), new.get(key), f"{path}.{key}" if path else key
            )
    elif old != new:
        yield f"{path}: {_label(old)} → {_label(new)}"


def _label(value: Any) -> str:
    return "なし" if value is None else str(value)
