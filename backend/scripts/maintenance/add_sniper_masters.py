#!/usr/bin/env python3
"""スナイパーライフルとジムスナイパーカスタムをマスターに追加するスクリプト.

既定は読み取りのみで、追加する内容を表示する。`--apply` を付けたときだけ書き込む。
登録済みの武器・機体は変えないため、管理画面で調整した値を上書きしない。
どちらも標準配備にしない。設計図を出す戦域は、追加した後に管理画面で設定する。

本番 DB には、発砲で位置がばれる仕組み（Issue #855）を入れた後に、
表示を確認して承認を得てから `--apply` で実行すること。先に入れると、
索敵範囲の狭い機体を一方的に撃てる。

Usage:
    cd backend
    uv run python scripts/maintenance/add_sniper_masters.py
    uv run python scripts/maintenance/add_sniper_masters.py --apply
"""

import argparse
import sys
from pathlib import Path

# プロジェクトルートをパスに追加
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from sqlmodel import Session

from app.db import engine
from app.models.models import (
    MasterBlueprintSettingsInput,
    MasterMobileSuit,
    MasterMobileSuitCreate,
    MasterMobileSuitSpec,
    MasterWeapon,
    MasterWeaponCreate,
    MasterWeaponSpec,
    Weapon,
)
from app.services.mobile_suit_service import MobileSuitService
from app.services.weapon_service import WeaponService

_SUB_WEAPON_ID = "beam_spray_gun"

SNIPER_RIFLE = MasterWeaponCreate(
    id="sniper_rifle",
    name="スナイパーライフル",
    price=1600,
    description="両手で構える長射程のビームライフル。一撃が重いが、連射はできない。",
    flavor_text="「見つけたときには、もう狙われている」——一発に全てを懸ける、長砲身の狙撃銃。",
    weapon=MasterWeaponSpec(
        power=480,
        range=1100.0,
        accuracy=90.0,
        type="BEAM",
        weapon_type="RANGED",
        optimal_range=850.0,
        decay_rate=0.05,
        is_two_handed=True,
        required_beam_generator_lv=3,
        # ビームライフルより、EN あたりの期待ダメージを低くする値
        en_cost=330,
        cooldown_sec=5.0,
        fire_arc_deg=15.0,
    ),
    blueprint=MasterBlueprintSettingsInput(is_standard_issue=False),
)


def _build_suit(session: Session) -> MasterMobileSuitCreate:
    """機体の追加リクエストを作る。初期装備は、武器マスターの今の値を使う."""
    sub_weapon = session.get(MasterWeapon, _SUB_WEAPON_ID)
    if sub_weapon is None:
        raise LookupError(f"武器マスターがありません: {_SUB_WEAPON_ID}")
    rifle = session.get(MasterWeapon, SNIPER_RIFLE.id)
    main_weapon = (
        Weapon(**{**rifle.weapon, "id": rifle.id, "name": rifle.name})
        if rifle is not None
        else Weapon(
            id=SNIPER_RIFLE.id,
            name=SNIPER_RIFLE.name,
            **SNIPER_RIFLE.weapon.model_dump(),
        )
    )
    return MasterMobileSuitCreate(
        id="gm_sniper_custom",
        name="GM Sniper Custom",
        name_ja="ジムスナイパーカスタム",
        model_number="RGM-79SC",
        price=4500,
        faction="FEDERATION",
        description="長距離狙撃用に改修したジム。索敵範囲が広いが、足は遅い。",
        flavor_text="「近づかれる前に終わらせる。それだけだ」——熟練兵に託された、遠距離戦の専門機。",
        weapon_slot_count=3,
        beam_generator_lv=3,
        specs=MasterMobileSuitSpec(
            max_hp=900,
            armor=65,
            mobility=1.1,
            max_speed=74.0,
            max_en=1200,
            en_recovery=60,
            sensor_range=1050.0,
            shooting_aptitude=1.3,
            melee_aptitude=0.8,
            accuracy_bonus=5.0,
            beam_resistance=0.12,
            physical_resistance=0.12,
            terrain_adaptability={"SPACE": "S", "FOREST": "C"},
            weapons=[
                main_weapon,
                Weapon(
                    **{
                        **sub_weapon.weapon,
                        "id": sub_weapon.id,
                        "name": sub_weapon.name,
                    }
                ),
            ],
        ),
        blueprint=MasterBlueprintSettingsInput(is_standard_issue=False),
    )


def add_masters(session: Session, *, apply: bool) -> list[str]:
    """未登録の武器と機体を表示し、`apply` のときだけ追加する。対象の ID を返す."""
    added: list[str] = []
    # 武器を書き込む前に作り、副武装が無いときに武器だけが残らないようにする。
    suit = (
        _build_suit(session)
        if session.get(MasterMobileSuit, "gm_sniper_custom") is None
        else None
    )
    if session.get(MasterWeapon, SNIPER_RIFLE.id) is None:
        weapon = SNIPER_RIFLE.weapon
        print(
            f"追加: {SNIPER_RIFLE.id} {SNIPER_RIFLE.name}"
            f" 価格 {SNIPER_RIFLE.price} / {weapon.type}・両手持ち / 威力 {weapon.power}"
            f" / 命中 {weapon.accuracy:g} / 射程 {weapon.range:g}（最適 {weapon.optimal_range:g}）"
            f" / 再使用待ち {weapon.cooldown_sec:g} 秒 / EN {weapon.en_cost}"
            f" / 必要ビームジェネレータLv {weapon.required_beam_generator_lv} / 設計図が必要"
        )
        if apply:
            WeaponService.create_master_weapon(session, SNIPER_RIFLE)
        added.append(SNIPER_RIFLE.id)
    if suit is not None:
        specs = suit.specs
        print(
            f"追加: {suit.id} {suit.name_ja}（{suit.model_number}）"
            f" 価格 {suit.price} / HP {specs.max_hp} / 装甲 {specs.armor}"
            f" / 最高速度 {specs.max_speed:g} / EN {specs.max_en}（回復 {specs.en_recovery}）"
            f" / 索敵 {specs.sensor_range:g} / 地形 {specs.terrain_adaptability}"
            f" / ビームジェネレータLv {suit.beam_generator_lv}"
            f" / {'・'.join(w.name for w in specs.weapons)} / 設計図が必要"
        )
        if apply:
            MobileSuitService.create_master_mobile_suit(session, suit)
        added.append(suit.id)
    return added


def main() -> None:
    """追加する内容を表示し、`--apply` のときだけ書き込む."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="DB に書き込む")
    args = parser.parse_args()

    with Session(engine) as session:
        if not add_masters(session, apply=args.apply):
            print("変更なし（武器も機体も登録済み）")
        elif args.apply:
            print("書き込みました")
        else:
            print("（--apply を付けると書き込みます）")


if __name__ == "__main__":
    main()
