"""NPC data definitions.

エースパイロットのマスターデータは ace_pilots テーブルで管理する。
参照は app.core.gamedata.get_ace_pilots() / get_ace_pilot_by_id() を使うこと。
"""

import random
from typing import Any

from app.engine.constants import (
    TACTICS_PRIORITY_SUPPORT,
    UNIT_ROLE_SNIPER,
    UNIT_ROLE_SUPPORT,
)

# --- Personality Types ---

PERSONALITY_TYPES = ["AGGRESSIVE", "CAUTIOUS", "SNIPER"]


def build_npc_tactics(personality: str, role: str | None = None) -> dict[str, str]:
    """性格とロールに応じた NPC の戦術設定を生成する.

    支援・狙撃ロールの NPC は、性格にかかわらず priority を SUPPORT にする
    （味方を攻撃している敵を優先して撃つ）。

    Returns:
        priority と range を持つ戦術設定。未知の性格は SNIPER として扱う。
    """
    if role in (UNIT_ROLE_SUPPORT, UNIT_ROLE_SNIPER):
        tactics = build_npc_tactics(personality)
        tactics["priority"] = TACTICS_PRIORITY_SUPPORT
        return tactics
    if personality == "AGGRESSIVE":
        return {"priority": random.choice(["CLOSEST", "WEAKEST"]), "range": "MELEE"}
    if personality == "CAUTIOUS":
        return {"priority": random.choice(["WEAKEST", "RANDOM"]), "range": "BALANCED"}
    return {"priority": "CLOSEST", "range": "RANGED"}


# --- NPC Weapons ---

NPC_WEAPON_ID_PREFIX = "npc_weapon_"
NPC_HEAT_HAWK_NAME = "Heat Hawk"
NPC_RIFLE_NAME = "Zaku Machine Gun"

# 自動生成 NPC の射撃武器と索敵範囲。機体マスターの量産機と同じ水準にする。
NPC_RIFLE_RANGE_SCALE = 1.5
NPC_RIFLE_RANGE_BOUNDS = (525, 675)
NPC_RIFLE_OPTIMAL_RANGE = 450.0
NPC_SENSOR_RANGE = 750.0

# NPC 機の機体名の末尾。除くと機体マスターの機体名になる。
NPC_NAME_SUFFIX = " (NPC)"

# 最適距離が射程を超えると、射程内のどこで攻撃しても命中率が下がる。
# 武器マスターのビームサーベル（射程 150m・最適距離 100m）と同じ比率にする。
NPC_HEAT_HAWK_OPTIMAL_RANGE_RATIO = 0.67


def npc_heat_hawk_melee_spec(weapon_range: float) -> dict[str, Any]:
    """自動生成 NPC の Heat Hawk を格闘武器として扱うためのスペックを返す."""
    return {
        "weapon_type": "MELEE",
        "is_melee": True,
        "optimal_range": round(weapon_range * NPC_HEAT_HAWK_OPTIMAL_RANGE_RATIO, 1),
    }


# --- NPC Pilot Name Generation ---
# 通常NPC（非エース）のパイロット名。機体名をそのままパイロット名に流用していた
# 問題（Issue #444）の修正用。組み合わせでランダムなパイロット名を生成する。

NPC_PILOT_FIRST_NAMES = [
    "Jin",
    "Marco",
    "Elena",
    "Kaito",
    "Fenn",
    "Sara",
    "Dmitri",
    "Youko",
    "Leon",
    "Nadia",
    "Ryo",
    "Ingrid",
    "Theo",
    "Mika",
    "Otto",
    "Renna",
    "Hugo",
    "Saya",
    "Viktor",
    "Aina",
]

NPC_PILOT_LAST_NAMES = [
    "Reyes",
    "Voss",
    "Kagura",
    "Halden",
    "Iskandar",
    "Brandt",
    "Sumeragi",
    "Falk",
    "Orlov",
    "Tessin",
    "Nakada",
    "Wexler",
    "Ardin",
    "Kessler",
    "Blanc",
    "Mizushima",
    "Karlsen",
    "Torres",
    "Fenrir",
    "Amagi",
]


def generate_npc_pilot_name() -> str:
    """通常NPC用のランダムなパイロット名(名 姓)を生成する."""
    first = random.choice(NPC_PILOT_FIRST_NAMES)
    last = random.choice(NPC_PILOT_LAST_NAMES)
    return f"{first} {last}"


# --- Battle Chatter (Personality-based dialogue) ---

BATTLE_CHATTER = {
    "AGGRESSIVE": {
        "attack": [
            "落ちろォォ！",
            "当たれ！",
            "逃がすか！",
            "そこだ！",
            "食らえ！",
            "いけぇ！",
        ],
        "hit": [
            "しまっ…！",
            "くっ…！",
            "痛いじゃないか！",
            "この程度か！",
            "まだまだ！",
        ],
        "destroyed": [
            "まだ…やれる…",
            "バカな…！",
            "こんなところで…",
            "認めん…認めんぞ…！",
        ],
        "miss": [
            "ちっ、外したか！",
            "しまった！",
            "くそっ！",
        ],
        "disengage": [
            "互角か…一度引く！",
            "仕切り直しだ！",
            "ちっ、間合いを取る！",
        ],
        "clash": [
            "押し切ってやる！",
            "やるな…！",
            "この程度で！",
        ],
    },
    "CAUTIOUS": {
        "attack": [
            "狙い撃つ！",
            "慎重に…",
            "これで決める！",
            "確実に仕留める！",
        ],
        "hit": [
            "まずい…！",
            "退くべきか…",
            "危険だ…",
            "距離を取らねば！",
        ],
        "destroyed": [
            "やはり…無理だったか…",
            "これまでか…",
            "判断を誤った…",
        ],
        "miss": [
            "慎重に行こう…",
            "焦るな…",
            "次だ…",
        ],
        "disengage": [
            "無理は禁物だ、一度下がる…",
            "このままでは押し切れない…",
            "体勢を立て直す！",
        ],
        "clash": [
            "くっ、受け止めたか…",
            "重い…！",
            "押し負けるわけには…",
        ],
    },
    "SNIPER": {
        "attack": [
            "狙撃する！",
            "捉えた…",
            "射程内だ！",
            "照準良し！",
        ],
        "hit": [
            "接近されたか！",
            "距離を取る！",
            "近すぎる！",
        ],
        "destroyed": [
            "射程が…足りなかった…",
            "接近を許すとは…",
        ],
        "miss": [
            "風を読み違えた…",
            "再照準…",
            "距離を測り直す…",
        ],
        "disengage": [
            "距離を取って撃ち直す！",
            "この間合いは不利だ…",
            "射程まで下がる！",
        ],
        "clash": [
            "接近戦は苦手だ…！",
            "弾け、距離を取る！",
            "この距離はまずい…",
        ],
    },
}
