#!/usr/bin/env python3
# backend/scripts/simulation/obstacle_bench.py
"""障害物への引っかかりを 4 対 4 のシミュレーションで計測する.

DB は使わない。機体はテスト用の固定データから読む（`--master-dir` で変えられる）。

Usage:
    python scripts/simulation/obstacle_bench.py
    python scripts/simulation/obstacle_bench.py --densities MEDIUM,DENSE --rounds 24
"""

from __future__ import annotations

import argparse
import logging
import math
import os
import random
import sys
import time
import uuid
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import partial
from pathlib import Path

# プロセスごとに numpy がスレッドを増やすと、並列実行でかえって遅くなる。
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np  # noqa: E402

_BACKEND_DIR = Path(__file__).resolve().parents[2]
sys.path.append(str(_BACKEND_DIR))

from app.engine import combat  # noqa: E402
from app.engine.battle_unit import to_battle_units  # noqa: E402
from app.engine.rng import seed_numpy_rngs  # noqa: E402
from app.engine.simulation import BattleSimulator  # noqa: E402
from app.models.models import BattleField, MobileSuit, Vector3, Weapon  # noqa: E402
from scripts.master_data import MOBILE_SUITS, load_master_data  # noqa: E402

_DT = 0.1
_TEAM_SIZE = 4
_SUIT_IDS: tuple[str, ...] = ("zaku_ii", "gm", "gouf", "gundam", "gelgoog", "dom")
# 縁からこの距離以内を「張り付き」の割合に数える (m)。
_EDGE_DISTANCE = 50.0
# 縁からこの距離未満に居続けた時間を測る (m)。
_NEAR_DISTANCE = 60.0
# 縁の近くでこの時間に動いた距離が `_STALL_TRAVEL` 未満なら、止まっているとみなす (s)。
_STALL_WINDOW = 5.0
_STALL_TRAVEL = 50.0


@dataclass(frozen=True)
class RoundResult:
    """1 戦分の計測値. 時間の単位は秒."""

    duration: float
    finished: bool
    edge_ratio: float
    longest_near: float
    longest_stall: float
    inside_steps: int
    sec_per_step: float


def _build_unit(master: dict, side: str, index: int) -> MobileSuit:
    specs = master["specs"]
    return MobileSuit(
        id=uuid.UUID(int=random.getrandbits(128)),
        name=f"{side}-{index}",
        max_hp=specs["max_hp"],
        current_hp=specs["max_hp"],
        armor=specs["armor"],
        mobility=specs["mobility"],
        sensor_range=specs.get("sensor_range", 500.0),
        beam_resistance=specs.get("beam_resistance", 0.0),
        physical_resistance=specs.get("physical_resistance", 0.0),
        melee_aptitude=specs.get("melee_aptitude", 1.0),
        shooting_aptitude=specs.get("shooting_aptitude", 1.0),
        weapons=[Weapon(**w) for w in specs["weapons"]],
        position=Vector3(x=0, y=0, z=0),
        side=side,
        team_id=f"{side}_TEAM",
    )


def _edge_distance(sim: BattleSimulator, unit: MobileSuit) -> float:
    """最も近い障害物の縁までの水平距離を返す. 内側なら負."""
    return min(
        (
            math.hypot(unit.position.x - o.position.x, unit.position.z - o.position.z)
            - o.radius
            for o in sim.obstacles
        ),
        default=math.inf,
    )


def run_round(
    density: str, max_seconds: float, master_dir: Path, seed: int
) -> RoundResult:
    """1 戦して計測値を返す."""
    # スポーン位置の警告が密度ごとに何十行も出て、結果の表が読めなくなる。
    logging.getLogger("app.engine").setLevel(logging.ERROR)
    random.seed(seed)
    np.random.seed(seed)
    seed_numpy_rngs(seed)
    combat._part_hit_rng.seed(seed)
    suits = {m["id"]: m for m in load_master_data(master_dir)[MOBILE_SUITS]}
    units = [
        _build_unit(suits[random.choice(_SUIT_IDS)], side, i)
        for side in ("PLAYER", "ENEMY")
        for i in range(_TEAM_SIZE)
    ]
    sim = BattleSimulator(
        *to_battle_units(units[0], units[1:]),
        battlefield=BattleField(obstacle_density=density),
    )

    samples = edge_samples = inside = steps = 0
    longest_near = longest_stall = 0.0
    near_steps: dict[uuid.UUID, int] = {}
    tracks: dict[uuid.UUID, list[tuple[float, float]]] = {}
    window = round(_STALL_WINDOW / _DT)
    elapsed = 0.0
    while not sim.is_finished and steps < round(max_seconds / _DT):
        start = time.perf_counter()
        sim.step(_DT)
        elapsed += time.perf_counter() - start
        steps += 1
        for unit in sim.units:
            if unit.current_hp <= 0:
                continue
            distance = _edge_distance(sim, unit)
            samples += 1
            edge_samples += distance <= _EDGE_DISTANCE
            inside += distance < -1e-6
            if distance >= _NEAR_DISTANCE:
                near_steps[unit.id] = 0
                tracks[unit.id] = []
                continue
            near_steps[unit.id] = near_steps.get(unit.id, 0) + 1
            longest_near = max(longest_near, near_steps[unit.id] * _DT)
            track = tracks.setdefault(unit.id, [])
            here = (unit.position.x, unit.position.z)
            # 止まっている間だけ伸びるよう、窓の幅だけ前の位置から離れたら捨てる。
            track.append(here)
            while len(track) > window and math.dist(track[0], here) >= _STALL_TRAVEL:
                track.pop(0)
            if len(track) > window:
                longest_stall = max(longest_stall, len(track) * _DT)
    return RoundResult(
        duration=steps * _DT,
        finished=sim.is_finished,
        edge_ratio=edge_samples / max(samples, 1),
        longest_near=longest_near,
        longest_stall=longest_stall,
        inside_steps=inside,
        sec_per_step=elapsed / max(steps, 1),
    )


def main() -> None:
    """密度ごとに計測し、結果を Markdown の表で出力する."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--densities", default="NONE,SPARSE,MEDIUM,DENSE")
    parser.add_argument("--rounds", type=int, default=8, help="密度ごとの試行回数")
    parser.add_argument("--seed", type=int, default=776)
    parser.add_argument("--max-seconds", type=float, default=150.0)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    parser.add_argument(
        "--master-dir",
        type=Path,
        default=_BACKEND_DIR / "tests" / "fixtures" / "master",
        help="機体のマスターを読む JSON ディレクトリ",
    )
    args = parser.parse_args()

    print(
        "| 密度 | 平均戦闘時間 | 決着 | 縁から 50m 以内 | 縁の近くの最長 "
        "| 縁の近くの最長（戦闘ごとの中央値） | 停止の最長 | 内側 | ms/step |"
    )
    print("|---|---|---|---|---|---|---|---|---|")
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for density in args.densities.split(","):
            run = partial(run_round, density, args.max_seconds, args.master_dir)
            results = list(pool.map(run, range(args.seed, args.seed + args.rounds)))
            print(
                f"| {density} "
                f"| {np.mean([r.duration for r in results]):.1f} 秒 "
                f"| {sum(r.finished for r in results)}/{len(results)} "
                f"| {np.mean([r.edge_ratio for r in results]):.0%} "
                f"| {max(r.longest_near for r in results):.1f} 秒 "
                f"| {np.median([r.longest_near for r in results]):.1f} 秒 "
                f"| {max(r.longest_stall for r in results):.1f} 秒 "
                f"| {sum(r.inside_steps for r in results)} "
                f"| {np.mean([r.sec_per_step for r in results]) * 1000:.1f} |",
                flush=True,
            )


if __name__ == "__main__":
    main()
