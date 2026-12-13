"""`run` の戦闘を別プロセスで実行するワーカー.

`run.py` は import 時に `app` を読み込む。ワーカーは `app.db` を差し替えてから
読み込む必要があるため、このモジュールのトップレベルでは標準ライブラリしか import しない。
（`ProcessPoolExecutor` は関数を参照で pickle するので、ワーカー側の最初の import がここになる）
"""

from typing import Any

# ワーカープロセス内の状態。`init_worker()` が1回だけ作る。
_state: dict[str, Any] = {}


def init_worker(roster: Any, max_steps: int) -> None:
    """ワーカーを初期化する。DB の遮断、エースの設定、戦闘に使う入力の組み立てを行う."""
    from scripts.simulation.local_sim import run

    run.forbid_database()
    from app.core.gamedata import use_static_ace_pilots

    use_static_ace_pilots(roster.ace_pilots)
    _state.update(
        roster=roster,
        max_steps=max_steps,
        conditions=run.roster_to_conditions(roster.conditions),
        mission=run.roster_mission(roster),
        masters=run.roster_mission_masters(roster),
        player_index=run.player_entry_index(roster),
    )


def run_battle_task(index: int, seed: int) -> Any:
    """`index` 戦目（シード `seed`）を実行して `BattleRecord` を返す."""
    from scripts.simulation.local_sim.run import run_one_battle

    return run_one_battle(
        _state["roster"],
        _state["conditions"],
        _state["player_index"],
        index,
        seed,
        _state["max_steps"],
        _state["mission"],
        _state["masters"],
    )
