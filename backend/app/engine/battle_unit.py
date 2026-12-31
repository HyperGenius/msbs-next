"""戦闘中のユニット表現."""

from typing import Any, cast

from sqlalchemy.orm import object_session

from app.models.models import MobileSuit


class BattleUnit:
    """SQLAlchemy の計装を通さずに `MobileSuit` の状態を読み書きする.

    `__dict__` を元の `MobileSuit` と共有する。どちらへの代入も、もう一方から見える。
    そのため、戦闘後の値を元の機体へ書き戻す処理は要らない。
    """

    __slots__ = ("__dict__", "_source", "id_str")

    id_str: str
    _source: MobileSuit

    def __init__(self, source: MobileSuit) -> None:
        """`source` と状態を共有するユニットを作る."""
        self.__dict__ = source.__dict__
        self._source = source
        self.id_str = str(source.id)

    normalize_parts = MobileSuit.normalize_parts
    get_active_weapon = MobileSuit.get_active_weapon

    def __repr__(self) -> str:
        """元の機体の内容を返す."""
        return f"BattleUnit({self._source!r})"


def to_battle_unit(source: MobileSuit) -> MobileSuit:
    """`MobileSuit` を戦闘用の軽量なユニットに変換する.

    戻り値の実体は `BattleUnit` で、エンジンが使う属性とメソッドだけを持つ。
    `model_dump()` などは元の機体で呼ぶ。

    Raises:
        ValueError: 機体が DB セッションに属している場合。計装を通さない代入は
            変更として検出されず、DB に保存されない。
    """
    if object_session(source) is not None:
        raise ValueError(
            "DB セッションに属する機体は変換できません。複製を渡してください"
        )
    unit: Any = BattleUnit(source)
    return cast(MobileSuit, unit)


def to_battle_units(
    player: MobileSuit, enemies: list[MobileSuit]
) -> tuple[MobileSuit, list[MobileSuit]]:
    """`BattleSimulator` に渡すプレイヤー機と敵機をまとめて変換する."""
    return to_battle_unit(player), [to_battle_unit(enemy) for enemy in enemies]
