"""機体のスナップショットに、パイロットの能力値とスキルを載せる・取り出す.

どの関数も DB セッションを使わない。
"""

from collections.abc import Iterable, Mapping
from dataclasses import fields
from typing import Any

from app.engine.calculator import PilotStats, UnitPilot
from app.models.models import Pilot

PILOT_KEY = "pilot"
_STAT_NAMES = tuple(f.name for f in fields(PilotStats))


def pilot_to_snapshot(pilot: Pilot) -> dict[str, Any]:
    """プレイヤーのパイロットを、スナップショットに入れる形にする."""
    return {
        "stats": {name: getattr(pilot, name) for name in _STAT_NAMES},
        "skills": dict(pilot.skills or {}),
    }


def ace_to_snapshot(ace_data: Mapping[str, Any]) -> dict[str, Any]:
    """エースのマスター（`get_ace_pilots()` の1件）を、スナップショットに入れる形にする."""
    return {
        "stats": dict(ace_data.get("stats") or {}),
        "skills": dict(ace_data.get("skills") or {}),
    }


def unit_pilot_from_snapshot(data: Mapping[str, Any]) -> UnitPilot:
    """スナップショットの `pilot` から、戦闘に渡すパイロットを作る.

    能力値が空なら None にし、性格ごとの値を使わせる。
    """
    stats = data.get("stats") or {}
    return UnitPilot(
        stats=(
            PilotStats(**{name: int(stats.get(name, 0)) for name in _STAT_NAMES})
            if stats
            else None
        ),
        skills={key: int(level) for key, level in (data.get("skills") or {}).items()},
    )


def collect_unit_pilots(snapshots: Iterable[Mapping[str, Any]]) -> dict[str, UnitPilot]:
    """機体のスナップショットから、機体 ID（str）→ パイロット の対応表を作る.

    `pilot` の無い機体（NPC と、反映前に登録されたエントリー）は含めない。
    """
    return {
        str(snapshot["id"]): unit_pilot_from_snapshot(snapshot[PILOT_KEY])
        for snapshot in snapshots
        if snapshot.get(PILOT_KEY)
    }
