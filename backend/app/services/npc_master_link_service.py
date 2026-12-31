"""自動生成の NPC 機と機体マスターを、機体名で対応づける.

NPC 機の機体名は ``{機体マスター名} (NPC)`` の形なので、末尾を除いて照合する。
"""

from collections import Counter
from dataclasses import dataclass, field

from sqlmodel import Session, col, select

from app.core.npc_data import NPC_NAME_SUFFIX
from app.models.models import MasterMobileSuit, MobileSuit
from app.services.mobile_suit_en_sync_service import NPC_USER_ID_PREFIX


@dataclass
class NpcMasterBackfillReport:
    """設定する（設定した）機体マスターIDの集計."""

    # (機体マスターID, 機体名) → 件数
    updated: Counter[tuple[str, str]] = field(default_factory=Counter)
    # 機体マスターの無い機体名 → 件数
    unmatched: Counter[str] = field(default_factory=Counter)

    @property
    def has_changes(self) -> bool:
        """更新する行が1つでもあるか."""
        return bool(self.updated)


def load_npc_masters(session: Session) -> dict[str, MasterMobileSuit]:
    """NPC 機と対応づける機体マスターを、機体名をキーにして返す. 練習機は含めない."""
    masters: dict[str, MasterMobileSuit] = {}
    stmt = (
        select(MasterMobileSuit)
        .where(col(MasterMobileSuit.is_trainer).is_(False))
        .order_by(col(MasterMobileSuit.id))
    )
    for master in session.exec(stmt).all():
        # 複製した機体マスターは機体名が重なる。毎回同じ行を選ぶため、ID の順で先の行を使う。
        masters.setdefault(master.name, master)
    return masters


def backfill_npc_master_id(session: Session) -> NpcMasterBackfillReport:
    """機体マスターIDの無い NPC 機に ID を設定し、件数を返す. 性能は変えない.

    commit はしない。呼び出し元が結果を見て commit か rollback を選ぶ。
    """
    report = NpcMasterBackfillReport()
    masters = load_npc_masters(session)
    stmt = select(MobileSuit).where(
        col(MobileSuit.master_mobile_suit_id).is_(None),
        col(MobileSuit.user_id).startswith(NPC_USER_ID_PREFIX),
        col(MobileSuit.is_ace).is_(False),
    )
    for ms in session.exec(stmt).all():
        master = masters.get(ms.name.removesuffix(NPC_NAME_SUFFIX))
        if master is None:
            report.unmatched[ms.name] += 1
            continue
        ms.master_mobile_suit_id = master.id
        session.add(ms)
        report.updated[(master.id, ms.name)] += 1
    return report
