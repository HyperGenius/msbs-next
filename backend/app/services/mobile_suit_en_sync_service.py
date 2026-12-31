"""機体マスターの EN・最高速度・索敵範囲を、作成済みの機体へ同期する.

機体のスペックは購入・作成時に機体マスターからコピーされるため、
機体マスターの値を変えても作成済みの ``mobile_suits`` は古い値のままになる。

コピー元は次の順に引く。
``master_mobile_suit_id`` が NULL の機体（カラム追加前に購入した機体や、バックフィル前の練習機）があるため。
練習機も機体マスターにある。

1. ``master_mobile_suit_id`` が指す機体マスター
2. 機体名が一致する機体マスター（地形適正・武器スロット数の解決と同じ）

- プレイヤー機: 同期する
- NPC 機（``user_id`` が ``npc-`` で始まる）: 管理画面で機体ごとに調整するため、
  ``include_npc`` を指定したときだけ同期する
- エース機の雛形（``ace_pilots.mobile_suit``）: エース専用の値を持たせるため同期しない

どれも機体強化の対象ではないので、機体マスターの値でそのまま上書きしてよい。
"""

from collections import Counter
from dataclasses import dataclass, field

from sqlmodel import Session, col, select

from app.models.models import MasterMobileSuit, MasterMobileSuitSpec, MobileSuit

SYNCABLE_FIELDS: tuple[str, ...] = (
    "max_en",
    "en_recovery",
    "max_speed",
    "sensor_range",
)

NPC_USER_ID_PREFIX = "npc-"

TARGET_PLAYER = "mobile_suits（プレイヤー機）"
TARGET_NPC = "mobile_suits（NPC機）"
TARGET_NPC_SKIPPED = "mobile_suits（NPC機・対象外）"


@dataclass
class MobileSuitEnSyncReport:
    """同期で変わる（変わった）値の集計."""

    # (同期先, コピー元ID, フィールド, 変更前, 変更後) → 件数
    changes: Counter[tuple[str, str, str, float, float]] = field(
        default_factory=Counter
    )
    # 同期先 → 更新した行数
    updated_rows: Counter[str] = field(default_factory=Counter)

    @property
    def has_changes(self) -> bool:
        """更新する行が1つでもあるか."""
        return any(
            target != TARGET_NPC_SKIPPED and count > 0
            for target, count in self.updated_rows.items()
        )


@dataclass
class _Sources:
    """コピー元の値."""

    # 機体マスターID → フィールド → 値
    values: dict[str, dict[str, float]]
    # 機体名 → コピー元ID
    ids_by_name: dict[str, str]


def syncable_values(specs: dict) -> dict[str, float]:
    """機体マスターの specs から、機体へコピーする EN・最高速度・索敵範囲を取り出す."""
    # specs にキーが無いものは既定値として扱う（バトルで使われる値と同じ）
    return {
        name: specs.get(name, MasterMobileSuitSpec.model_fields[name].get_default())
        for name in SYNCABLE_FIELDS
    }


def _load_sources(session: Session, source_ids: list[str] | None) -> _Sources:
    values: dict[str, dict[str, float]] = {}
    ids_by_name: dict[str, str] = {}
    stmt = select(MasterMobileSuit)
    if source_ids:
        stmt = stmt.where(col(MasterMobileSuit.id).in_(source_ids))
    for mms in session.exec(stmt).all():
        values[mms.id] = syncable_values(mms.specs or {})
        ids_by_name[mms.name] = mms.id

    missing = sorted(set(source_ids or []) - values.keys())
    if missing:
        raise ValueError(f"機体マスターに無いIDです: {', '.join(missing)}")
    return _Sources(values=values, ids_by_name=ids_by_name)


def _source_id(ms: MobileSuit, sources: _Sources) -> str | None:
    if ms.master_mobile_suit_id is not None:
        return (
            ms.master_mobile_suit_id
            if ms.master_mobile_suit_id in sources.values
            else None
        )
    return sources.ids_by_name.get(ms.name)


def _target(ms: MobileSuit) -> str | None:
    if ms.user_id is None:
        # マッチング時に作られるエース機のコピーなど。編集対象にしない
        return None
    if ms.user_id.startswith(NPC_USER_ID_PREFIX):
        return TARGET_NPC
    return TARGET_PLAYER


def sync_mobile_suit_en(
    session: Session,
    master_ids: list[str] | None = None,
    include_npc: bool = False,
) -> MobileSuitEnSyncReport:
    """機体マスターの EN・最高速度・索敵範囲を作成済みの機体へ反映し、変わった値を返す.

    master_ids には機体マスターIDを指定する。None なら全件を対象にする。
    commit はしない。呼び出し元が結果を見て commit か rollback を選ぶ。
    """
    report = MobileSuitEnSyncReport()

    with session.no_autoflush:
        sources = _load_sources(session, master_ids)
        if not sources.values:
            return report

        stmt = select(MobileSuit).where(
            col(MobileSuit.master_mobile_suit_id).in_(list(sources.values))
            | (
                col(MobileSuit.master_mobile_suit_id).is_(None)
                & col(MobileSuit.name).in_(list(sources.ids_by_name))
            )
        )
        for ms in session.exec(stmt).all():
            target = _target(ms)
            source_id = _source_id(ms, sources)
            if target is None or source_id is None:
                continue
            diffs = {
                name: (getattr(ms, name), new)
                for name, new in sources.values[source_id].items()
                if getattr(ms, name) != new
            }
            if not diffs:
                continue
            if target == TARGET_NPC and not include_npc:
                target = TARGET_NPC_SKIPPED
            else:
                for name, (_, new) in diffs.items():
                    setattr(ms, name, new)
                session.add(ms)
            for name, (old, new) in diffs.items():
                report.changes[(target, source_id, name, old, new)] += 1
            report.updated_rows[target] += 1

    return report
