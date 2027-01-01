"""出撃ビルドの所見のしきい値を決めるため、集計値の分布と所見が出る割合を測る.

定期バトルと同じ個人戦を回し、参加した全機を1件ずつ集計する。DB には接続しない。
対戦は `--master-dir` のマスターから作る。`--roster` を渡すと、その機体でも戦う。

backend/ で実行する:
    python -m scripts.simulation.local_sim.findings_bench --out /tmp/stats.json
    python -m scripts.simulation.local_sim.findings_bench --stats /tmp/stats.json

2つ目は保存した集計を読むだけなので、しきい値を変えた結果をすぐ確かめられる。
"""

import argparse
import copy
import json
import os
import random
from collections import Counter
from collections.abc import Iterable
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

# プロセスごとに numpy がスレッドを増やすと、並列実行でかえって遅くなる。
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np

from scripts.master_data import (
    ACE_PILOTS,
    ENVIRONMENTS,
    FIXTURE_DIR,
    MOBILE_SUITS,
    THEATERS,
    WEAPONS,
    MasterData,
    read_master_dir,
)
from scripts.simulation.local_sim.roster import (
    Roster,
    RosterConditions,
    RosterEntry,
    RosterEnvironmentProfile,
    RosterSource,
    load_roster,
)

_QUANTILES = (10, 25, 50, 75, 90)
_TACTICS_RANGES = ("MELEE", "RANGED", "BALANCED")
_THEATER_SEED_STRIDE = 1000

Sample = dict[str, Any]


def _init_worker() -> None:
    from scripts.simulation.local_sim.run import forbid_database

    forbid_database()


def build_master_roster(
    data: MasterData, theater: dict, unit_count: int, seed: int
) -> Roster:
    """マスターの機体・武器・交戦距離の設定を無作為に組み合わせた個人戦を作る.

    ミノフスキー濃度は、戦域の変動幅の中から無作為に選ぶ。
    """
    rng = random.Random(seed)
    environment = next(
        e for e in data[ENVIRONMENTS] if e["id"] == theater["environment_id"]
    )
    profile_fields = RosterEnvironmentProfile.model_fields
    # EN を使う武器と弾数のある武器は、エースの機体に多い。
    aces = [ace["mobile_suit"] for ace in data[ACE_PILOTS]]
    suits = [{"name": m["name"], **m["specs"]} for m in data[MOBILE_SUITS]] + aces
    weapon_pool = [{"name": w["name"], **w["weapon"]} for w in data[WEAPONS]] + [
        weapon for ace in aces for weapon in ace["weapons"]
    ]
    entries = []
    for index in range(unit_count):
        specs = rng.choice(suits)
        weapons = [
            {**weapon, "id": f"weapon_{index}_{slot}"}
            for slot, weapon in enumerate(rng.sample(weapon_pool, k=2))
        ]
        unit_id = f"00000000-0000-4000-8000-{index:012d}"
        entries.append(
            RosterEntry(
                source=RosterSource(kind="mobile_suit", mobile_suit_id=unit_id),
                is_npc=False,
                snapshot={
                    **specs,
                    "id": unit_id,
                    "current_hp": specs["max_hp"],
                    "weapons": weapons,
                    "tactics": {
                        "priority": "CLOSEST",
                        "range": rng.choice(_TACTICS_RANGES),
                    },
                    "position": {"x": 0, "y": 0, "z": 0},
                    "side": "PLAYER" if index == 0 else "ENEMY",
                    "team_id": None,
                },
            )
        )
    variance = theater["minovsky_variance"]
    density = theater["base_minovsky"] + rng.uniform(-variance, variance)
    return Roster(
        name=theater["id"],
        fetched_at=datetime.now(UTC),
        conditions=RosterConditions(
            theater_id=theater["id"],
            environment=environment["id"],
            environment_profile=RosterEnvironmentProfile(
                **{k: v for k, v in environment.items() if k in profile_fields},
                environment_id=environment["id"],
            ),
            minovsky_density=min(1.0, max(0.0, density)),
            battlefield={
                "obstacle_density": theater["obstacle_density"]
                or environment["default_obstacle_density"],
                "spawn_layout": theater["spawn_layout"],
            },
        ),
        entries=entries,
    )


def run_battle_samples(roster: Roster, seed: int, max_steps: int) -> list[Sample]:
    """1戦を実行し、参加した全機の集計を返す."""
    from app.engine.build_diagnosis import compute_build_diagnosis_stats
    from app.services.battle_execution import (
        prepare_battle_units,
        run_battle,
        seed_battle_rngs,
    )
    from app.services.pilot_snapshot import collect_unit_pilots
    from scripts.simulation.local_sim.run import (
        roster_battle_state,
        roster_to_conditions,
    )

    snapshots = [copy.deepcopy(entry.snapshot) for entry in roster.entries]
    with roster_battle_state(roster):
        seed_battle_rngs(seed)
        player, enemies = prepare_battle_units(snapshots[0], snapshots[1:])
        simulator = run_battle(
            player,
            enemies,
            roster_to_conditions(roster.conditions),
            max_steps,
            unit_pilots=collect_unit_pilots(snapshots),
        ).simulator
    return [
        {
            "source": roster.name,
            "stats": compute_build_diagnosis_stats(
                unit, simulator.logs, simulator.get_terrain_grade(unit)
            ),
        }
        for unit in [player, *enemies]
    ]


def collect_samples(args: argparse.Namespace) -> list[Sample]:
    """全条件の戦闘を並列に実行し、集計を条件とシードの順に返す."""
    data = read_master_dir(args.master_dir)
    jobs = [
        (
            build_master_roster(data, theater, args.units, seed),
            seed,
        )
        for number, theater in enumerate(data[THEATERS])
        for seed in range(
            args.seed + number * _THEATER_SEED_STRIDE,
            args.seed + number * _THEATER_SEED_STRIDE + args.rounds,
        )
    ]
    jobs += [
        (roster, args.seed + i)
        for roster in map(load_roster, args.roster)
        for i in range(args.roster_rounds)
    ]
    with ProcessPoolExecutor(args.workers, initializer=_init_worker) as pool:
        futures = [
            pool.submit(run_battle_samples, roster, seed, args.steps)
            for roster, seed in jobs
        ]
        return [sample for future in futures for sample in future.result()]


def parse_args() -> argparse.Namespace:
    """コマンドラインの引数を読む."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master-dir", type=Path, default=FIXTURE_DIR)
    parser.add_argument("--rounds", type=int, default=10, help="1戦域あたりの戦闘数")
    parser.add_argument("--units", type=int, default=12, help="1戦の機体数")
    parser.add_argument("--roster", action="append", default=[])
    parser.add_argument(
        "--roster-rounds", type=int, default=5, help="1ロスターあたりの戦闘数"
    )
    parser.add_argument("--steps", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=798)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--out", type=Path, help="集計を保存するファイル")
    parser.add_argument("--stats", type=Path, help="保存した集計。戦闘を実行しない")
    return parser.parse_args()


def _metrics(stats: Sample) -> Iterable[tuple[str, float]]:
    """1機の集計から、しきい値と比べる値を取り出す."""
    from app.engine.build_findings import MIN_ATTEMPTS

    attempts = sum(w["attempts"] for w in stats["weapons"])
    yield "攻撃回数", attempts
    for weapon in stats["weapons"]:
        optimal = weapon["avg_optimal_hit_chance"]
        if (
            weapon["damage_type"] == "MELEE"
            or weapon["attempts"] < MIN_ATTEMPTS
            or not optimal
        ):
            continue
        yield "射撃武器の命中率 (%)", weapon["avg_hit_chance"]
        yield "最適距離との差の大きさ (m)", weapon["avg_abs_distance_gap"]
        yield "最適距離に比べた命中率の低下", 1 - weapon["avg_hit_chance"] / optimal
    for reason, blocked in stats["blocked_attacks"].items():
        # 起きなかった機体が多いため、起きた機体だけで分布を見る。
        if blocked["count"]:
            ratio = blocked["count"] / (blocked["count"] + attempts)
            yield f"撃てなかった割合 {reason}（起きた機体）", ratio
    total = sum(taken["damage"] for taken in stats["damage_taken"].values())
    for damage_type, resistance in stats["resistances"].items():
        damage = stats["damage_taken"][damage_type]["damage"]
        prevented = damage * resistance / (1 - resistance)
        yield f"{damage_type} の被ダメージ / 最大 HP", damage / stats["max_hp"]
        if total:
            yield f"{damage_type} の被ダメージ / 全ダメージ", damage / total
        yield f"{damage_type} の耐性で防いだ量 / 最大 HP", prevented / stats["max_hp"]


def _print_distributions(samples: list[Sample]) -> None:
    values: dict[str, list[float]] = {}
    for sample in samples:
        for name, value in _metrics(sample["stats"]):
            values.setdefault(name, []).append(value)
        environment = sample["stats"]["environment"]
        if environment["ranged_attempts"]:
            penalty = 1 - (
                environment["avg_minovsky_multiplier"]
                * environment["avg_environment_multiplier"]
            )
            name = f"戦場による射撃の命中率の低下 {sample['source']}"
            values.setdefault(name, []).append(penalty)
    print("| 値 | 件数 | " + " | ".join(f"{q}%" for q in _QUANTILES) + " |")
    print("|---" * (len(_QUANTILES) + 2) + "|")
    for name, series in values.items():
        cells = " | ".join(f"{v:.3g}" for v in np.percentile(series, _QUANTILES))
        print(f"| {name} | {len(series)} | {cells} |")


def _print_finding_rates(samples: list[Sample]) -> None:
    """条件ごとに、所見の件数と種別ごとの出る割合を出力する."""
    from app.engine.build_findings import dump_build_findings

    sources = list(dict.fromkeys(sample["source"] for sample in samples))
    rates: dict[str, Counter[str]] = {source: Counter() for source in sources}
    for sample in samples:
        findings = dump_build_findings(sample["stats"]) or []
        counter = rates[sample["source"]]
        counter["機体数"] += 1
        counter[f"所見 {len(findings)}件"] += 1
        for finding in findings:
            detail = finding["evidence"].get("reason", "")
            counter[f"{finding['direction']} {finding['kind']} {detail}".strip()] += 1
    names = sorted({name for counter in rates.values() for name in counter})
    print("\n| 所見 | " + " | ".join(sources) + " |")
    print("|---" * (len(sources) + 1) + "|")
    for name in names:
        cells = [
            str(c[name]) if name == "機体数" else f"{c[name] / c['機体数']:.0%}"
            for c in rates.values()
        ]
        print(f"| {name} | " + " | ".join(cells) + " |")


def main() -> None:
    """集計を集め、分布と所見が出る割合を Markdown の表で出力する."""
    args = parse_args()
    if args.stats:
        samples = json.loads(args.stats.read_text(encoding="utf-8"))
    else:
        samples = collect_samples(args)
    if args.out:
        args.out.write_text(json.dumps(samples, ensure_ascii=False), encoding="utf-8")
    _init_worker()
    _print_distributions(samples)
    _print_finding_rates(samples)


if __name__ == "__main__":
    main()
