#!/usr/bin/env python3
"""NPC だけに出ていた 4 機（リック・ドム・アッガイ・ズゴック・ギャン）を機体マスターに追加するスクリプト.

既定は読み取りのみで、追加する機体を表示する。`--apply` を付けたときだけ書き込む。
登録済みの機体は変えないため、管理画面で調整した値を上書きしない。
本番 DB には、表示を確認して承認を得てから `--apply` で実行すること。

Usage:
    cd backend
    uv run python scripts/maintenance/add_npc_mobile_suit_masters.py
    uv run python scripts/maintenance/add_npc_mobile_suit_masters.py --apply
"""

import argparse
import sys
from pathlib import Path
from typing import Any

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
    Weapon,
)
from app.services.mobile_suit_service import MobileSuitService

# name は自動生成 NPC の機体名（末尾の " (NPC)" を除いたもの）と一致させる。
# 違う名前にすると、NPC と対応づかない
_SUITS: list[dict[str, Any]] = [
    {
        "id": "rick_dom",
        "name": "Rick Dom",
        "name_ja": "リック・ドム",
        "model_number": "MS-09R",
        "price": 1400,
        "description": "ドムを宇宙用に改修した重モビルスーツ。宇宙での推力に優れる。",
        "flavor_text": "「地を滑る必要はない、ここには地面がないんだ」——熱核ロケットに換装した、宇宙の重騎兵。",
        "weapon_slot_count": 3,
        "beam_generator_lv": 0,
        "is_standard_issue": False,
        "weapon_id": "giant_bazooka",
        "specs": {
            "max_hp": 1000,
            "armor": 80,
            "mobility": 0.9,
            "max_speed": 95.0,
            "max_en": 350,
            "en_recovery": 10,
            "sensor_range": 750.0,
            "shooting_aptitude": 1.1,
            "melee_aptitude": 1.0,
            "evasion_bonus": 0.0,
            "turning_bonus": 0.9,
            "acceleration_bonus": 1.0,
            "beam_resistance": 0.1,
            "physical_resistance": 0.25,
            "terrain_adaptability": {"SPACE": "S", "FOREST": "C"},
        },
    },
    {
        "id": "acguy",
        "name": "Acguy",
        "name_ja": "アッガイ",
        "model_number": "MSM-04",
        "price": 700,
        "description": "隠密行動を得意とする水陸両用モビルスーツ。安価で扱いやすい。",
        "flavor_text": "「見つからなければ、撃たれもしない」——ザクの部品を流用した、忍び寄る水陸両用機。",
        "weapon_slot_count": 2,
        "beam_generator_lv": 0,
        "is_standard_issue": True,
        "weapon_id": "zaku_mg",
        "specs": {
            "max_hp": 800,
            "armor": 55,
            "mobility": 1.0,
            "max_speed": 78.0,
            "max_en": 250,
            "en_recovery": 0,
            "sensor_range": 700.0,
            "shooting_aptitude": 0.9,
            "melee_aptitude": 1.1,
            "evasion_bonus": 4.0,
            "turning_bonus": 1.0,
            "acceleration_bonus": 0.9,
            "beam_resistance": 0.05,
            "physical_resistance": 0.2,
            "terrain_adaptability": {"SPACE": "C"},
        },
    },
    {
        "id": "z_gok",
        "name": "Z'Gok",
        "name_ja": "ズゴック",
        "model_number": "MSM-07",
        "price": 1300,
        "description": "陸上でも高い運動性を持つ水陸両用モビルスーツ。ビーム兵器を扱える。",
        "flavor_text": "「陸に上がったからといって、鈍ると思うな」——水陸両用機の完成形と呼ばれた一機。",
        "weapon_slot_count": 3,
        "beam_generator_lv": 1,
        "is_standard_issue": False,
        "weapon_id": "beam_spray_gun",
        "specs": {
            "max_hp": 950,
            "armor": 75,
            "mobility": 1.1,
            "max_speed": 88.0,
            "max_en": 600,
            "en_recovery": 10,
            "sensor_range": 750.0,
            "shooting_aptitude": 1.0,
            "melee_aptitude": 1.2,
            "evasion_bonus": 0.0,
            "turning_bonus": 1.0,
            "acceleration_bonus": 1.0,
            "beam_resistance": 0.12,
            "physical_resistance": 0.2,
            "terrain_adaptability": {"SPACE": "C"},
        },
    },
    {
        "id": "gyan",
        "name": "Gyan",
        "name_ja": "ギャン",
        "model_number": "YMS-15",
        "price": 2200,
        "description": "白兵戦に特化した試作モビルスーツ。ビームサーベルと盾で戦う。",
        "flavor_text": "「間合いに入れば、こちらのものだ」——次期主力の座を争った、騎士のような試作機。",
        "weapon_slot_count": 3,
        "beam_generator_lv": 2,
        "is_standard_issue": False,
        "weapon_id": "beam_saber",
        "specs": {
            "max_hp": 1050,
            "armor": 80,
            "mobility": 1.4,
            "max_speed": 95.0,
            "max_en": 700,
            "en_recovery": 15,
            "sensor_range": 800.0,
            "shooting_aptitude": 0.9,
            "melee_aptitude": 1.4,
            "evasion_bonus": 3.0,
            "turning_bonus": 1.2,
            "acceleration_bonus": 1.2,
            "beam_resistance": 0.15,
            "physical_resistance": 0.15,
            "terrain_adaptability": {},
        },
    },
]


def build_requests(session: Session) -> list[MasterMobileSuitCreate]:
    """未登録の機体の追加リクエストを作る。初期装備は武器マスターの今の値を使う."""
    requests = []
    for suit in _SUITS:
        if session.get(MasterMobileSuit, suit["id"]) is not None:
            continue
        master_weapon = session.get(MasterWeapon, suit["weapon_id"])
        if master_weapon is None:
            raise LookupError(f"武器マスターがありません: {suit['weapon_id']}")
        weapon = Weapon(
            **{
                **master_weapon.weapon,
                "id": master_weapon.id,
                "name": master_weapon.name,
            }
        )
        fields = {
            key: value
            for key, value in suit.items()
            if key not in ("specs", "weapon_id", "is_standard_issue")
        }
        requests.append(
            MasterMobileSuitCreate(
                **fields,
                faction="ZEON",
                specs=MasterMobileSuitSpec(**suit["specs"], weapons=[weapon]),
                blueprint=MasterBlueprintSettingsInput(
                    is_standard_issue=suit["is_standard_issue"]
                ),
            )
        )
    return requests


def add_masters(session: Session, *, apply: bool) -> list[str]:
    """未登録の機体を表示し、`apply` のときだけ追加する。対象の ID を返す."""
    requests = build_requests(session)
    for request in requests:
        specs = request.specs
        standard = request.blueprint is not None and request.blueprint.is_standard_issue
        print(
            f"追加: {request.id} {request.name_ja}（{request.model_number}）"
            f" 価格 {request.price} / HP {specs.max_hp} / 装甲 {specs.armor}"
            f" / 最高速度 {specs.max_speed:g} / EN {specs.max_en}（回復 {specs.en_recovery}）"
            f" / 索敵 {specs.sensor_range:g} / 地形 {specs.terrain_adaptability}"
            f" / {specs.weapons[0].name} / {'標準配備' if standard else '設計図が必要'}"
        )
        if apply:
            MobileSuitService.create_master_mobile_suit(session, request)
    return [request.id for request in requests]


def main() -> None:
    """追加する機体を表示し、`--apply` のときだけ書き込む."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="DB に書き込む")
    args = parser.parse_args()

    with Session(engine) as session:
        if not add_masters(session, apply=args.apply):
            print("変更なし（4 機とも登録済み）")
        elif args.apply:
            print("書き込みました")
        else:
            print("（--apply を付けると書き込みます）")


if __name__ == "__main__":
    main()
