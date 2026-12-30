"""ファジィ推論エンジン.

メンバーシップ関数の評価・ルール推論・デファジフィケーションを担うコアライブラリ。
ルールセットは JSON ファイルとして外部化し、StrategyMode に応じてロードする設計。

Usage:
    from app.engine.fuzzy_engine import FuzzyEngine

    engine = FuzzyEngine.from_json("backend/data/fuzzy_rules/aggressive.json")
    result = engine.infer({"hp_ratio": 0.8, "enemy_count_near": 1})
"""

from __future__ import annotations

import hashlib
import json
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np


def _file_hash(path: Path) -> str:
    """ファイルの SHA-256 ハッシュを返す.

    Args:
        path: ハッシュを計算するファイルのパス

    Returns:
        SHA-256 ハッシュの16進数文字列
    """
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ---------------------------------------------------------------------------
# メンバーシップ関数（抽象基底 + 具体実装）
# ---------------------------------------------------------------------------


class MembershipFunction(ABC):
    """メンバーシップ関数の抽象基底クラス."""

    @abstractmethod
    def evaluate(self, x: float) -> float:
        """入力値 x に対するメンバーシップ度（0.0〜1.0）を返す.

        Args:
            x: 入力値

        Returns:
            float: メンバーシップ度（0.0〜1.0）
        """

    @abstractmethod
    def support_range(self) -> tuple[float, float]:
        """メンバーシップ関数が非ゼロになる範囲 [min, max] を返す."""

    @abstractmethod
    def evaluate_array(self, x: np.ndarray) -> np.ndarray:
        """`evaluate()` のベクトル化版（重心デファジフィケーションの数値積分用）.

        Args:
            x: 入力値の配列

        Returns:
            各要素に対応するメンバーシップ度の配列（0.0〜1.0）
        """


class TriangleMF(MembershipFunction):
    """三角形型メンバーシップ関数.

    Args:
        a: 左端（メンバーシップ度 0 の始点）
        b: 頂点（メンバーシップ度 1 の点）
        c: 右端（メンバーシップ度 0 の終点）
    """

    def __init__(self, a: float, b: float, c: float) -> None:
        """パラメータの順序を検査して初期化."""
        if not (a <= b <= c):
            raise ValueError(f"TriangleMF: パラメータ順序違反 a={a}, b={b}, c={c}")
        self.a = a
        self.b = b
        self.c = c

    def evaluate(self, x: float) -> float:
        """三角形メンバーシップ関数の評価."""
        a, b, c = self.a, self.b, self.c
        # 左端は open（x < a で 0）、右端は open（x > c で 0）
        if x < a or x > c:
            return 0.0
        if x <= b:
            return (x - a) / (b - a) if b != a else 1.0
        return (c - x) / (c - b) if c != b else 1.0

    def support_range(self) -> tuple[float, float]:
        """メンバーシップ関数が非ゼロになる範囲 [min, max] を返す."""
        return (self.a, self.c)

    def evaluate_array(self, x: np.ndarray) -> np.ndarray:
        """三角形メンバーシップ関数のベクトル化評価."""
        a, b, c = self.a, self.b, self.c
        left = (x - a) / (b - a) if b != a else np.ones_like(x)
        right = (c - x) / (c - b) if c != b else np.ones_like(x)
        y = np.where(x <= b, left, right)
        return np.where((x < a) | (x > c), 0.0, y)


class TrapezoidMF(MembershipFunction):
    """台形型メンバーシップ関数.

    Args:
        a: 左端（メンバーシップ度 0 の始点）
        b: 左肩（メンバーシップ度 1 の始点）
        c: 右肩（メンバーシップ度 1 の終点）
        d: 右端（メンバーシップ度 0 の終点）
    """

    def __init__(self, a: float, b: float, c: float, d: float) -> None:
        """パラメータの順序を検査して初期化."""
        if not (a <= b <= c <= d):
            raise ValueError(
                f"TrapezoidMF: パラメータ順序違反 a={a}, b={b}, c={c}, d={d}"
            )
        self.a = a
        self.b = b
        self.c = c
        self.d = d

    def evaluate(self, x: float) -> float:
        """台形メンバーシップ関数の評価."""
        a, b, c, d = self.a, self.b, self.c, self.d
        # 左端は open（x < a で 0）、右端は open（x > d で 0）
        if x < a or x > d:
            return 0.0
        if b <= x <= c:
            return 1.0
        if x < b:
            return (x - a) / (b - a) if b != a else 1.0
        # c < x <= d
        return (d - x) / (d - c) if d != c else 1.0

    def support_range(self) -> tuple[float, float]:
        """メンバーシップ関数が非ゼロになる範囲 [min, max] を返す."""
        return (self.a, self.d)

    def evaluate_array(self, x: np.ndarray) -> np.ndarray:
        """台形メンバーシップ関数のベクトル化評価."""
        a, b, c, d = self.a, self.b, self.c, self.d
        left = (x - a) / (b - a) if b != a else np.ones_like(x)
        right = (d - x) / (d - c) if d != c else np.ones_like(x)
        y = np.where(x < b, left, np.where(x <= c, 1.0, right))
        return np.where((x < a) | (x > d), 0.0, y)


def _build_mf(mf_type: str, params: list[float]) -> MembershipFunction:
    """JSON の type / params からメンバーシップ関数オブジェクトを生成する."""
    if mf_type == "triangle":
        if len(params) != 3:
            raise ValueError(f"triangle には3つのパラメータが必要です: {params}")
        return TriangleMF(*params)
    if mf_type == "trapezoid":
        if len(params) != 4:
            raise ValueError(f"trapezoid には4つのパラメータが必要です: {params}")
        return TrapezoidMF(*params)
    raise ValueError(f"未知のメンバーシップ関数タイプ: {mf_type}")


# ---------------------------------------------------------------------------
# ルール・ルールセット
# ---------------------------------------------------------------------------


@dataclass
class FuzzyCondition:
    """単一条件: ある入力変数がある集合に属するか."""

    variable: str
    set: str


@dataclass
class FuzzyOutput:
    """ルール出力: ある出力変数にある集合を割り当てる."""

    variable: str
    set: str


@dataclass
class FuzzyRule:
    """単一のファジィルール."""

    id: str
    conditions: list[FuzzyCondition]
    operator: str  # "AND" or "OR"
    output: FuzzyOutput
    weight: float = field(default=1.0)


@dataclass
class FuzzyRuleSet:
    """JSON からロードしたルールセット一式."""

    strategy: str
    layer: str
    rules: list[FuzzyRule]
    # {variable_name: {set_name: MembershipFunction}}
    membership_functions: dict[str, dict[str, MembershipFunction]]

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> FuzzyRuleSet:
        """辞書（JSON デシリアライズ済み）からルールセットを生成する."""
        strategy = data["strategy"]
        layer = data.get("layer", "")

        # メンバーシップ関数のロード
        mfs: dict[str, dict[str, MembershipFunction]] = {}
        for var_name, sets in data.get("membership_functions", {}).items():
            mfs[var_name] = {}
            for set_name, mf_def in sets.items():
                mfs[var_name][set_name] = _build_mf(mf_def["type"], mf_def["params"])

        # ルールのロード
        rules: list[FuzzyRule] = []
        for rule_data in data.get("rules", []):
            conditions = [
                FuzzyCondition(variable=c["variable"], set=c["set"])
                for c in rule_data["conditions"]
            ]
            output = FuzzyOutput(
                variable=rule_data["output"]["variable"],
                set=rule_data["output"]["set"],
            )
            rules.append(
                FuzzyRule(
                    id=rule_data["id"],
                    conditions=conditions,
                    operator=rule_data.get("operator", "AND").upper(),
                    output=output,
                    weight=float(rule_data.get("weight", 1.0)),
                )
            )

        return cls(
            strategy=strategy,
            layer=layer,
            rules=rules,
            membership_functions=mfs,
        )

    @classmethod
    def from_json(cls, path: str | Path) -> FuzzyRuleSet:
        """JSON ファイルからルールセットをロードする."""
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return cls.from_dict(data)


# ---------------------------------------------------------------------------
# ファジフィケーション
# ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class _CompiledVariable:
    """ファジフィケーション用に前計算した変数."""

    name: str
    # 全集合の support_range を合わせた範囲。入力値をここへクランプする。
    lower: float
    upper: float
    evaluators: tuple[tuple[str, Callable[[float], float]], ...]


def _compile_variables(
    membership_functions: dict[str, dict[str, MembershipFunction]],
) -> tuple[_CompiledVariable, ...]:
    """メンバーシップ関数の定義から、変数ごとの範囲と評価関数を用意する."""
    variables: list[_CompiledVariable] = []
    for name, mf_sets in membership_functions.items():
        if not mf_sets:
            continue
        ranges = [mf.support_range() for mf in mf_sets.values()]
        variables.append(
            _CompiledVariable(
                name=name,
                lower=min(lo for lo, _ in ranges),
                upper=max(hi for _, hi in ranges),
                evaluators=tuple(
                    (set_name, mf.evaluate) for set_name, mf in mf_sets.items()
                ),
            )
        )
    return tuple(variables)


def _fuzzify(
    inputs: dict[str, float],
    variables: tuple[_CompiledVariable, ...],
) -> dict[str, dict[str, float]]:
    """入力値を各ファジィ集合へのメンバーシップ度に変換する.

    範囲外の入力値は、変数の範囲の端へクランプする。

    Returns:
        {変数名: {集合名: メンバーシップ度}}。入力に無い変数は含まない。
    """
    fuzzified: dict[str, dict[str, float]] = {}
    for var in variables:
        if var.name not in inputs:
            continue
        x = max(var.lower, min(var.upper, inputs[var.name]))
        fuzzified[var.name] = {
            set_name: evaluate(x) for set_name, evaluate in var.evaluators
        }
    return fuzzified


# ---------------------------------------------------------------------------
# ルール評価（推論）
# ---------------------------------------------------------------------------

# (条件の (変数名, 集合名) の列, AND なら True, 重み, 出力変数名, 出力集合名)
_CompiledRule = tuple[tuple[tuple[str, str], ...], bool, float, str, str]


def _compile_rules(rules: list[FuzzyRule]) -> tuple[_CompiledRule, ...]:
    """ルールを、評価ループで展開しやすいタプルに変換する. 条件の無いルールは除く."""
    return tuple(
        (
            tuple((c.variable, c.set) for c in rule.conditions),
            rule.operator == "AND",
            rule.weight,
            rule.output.variable,
            rule.output.set,
        )
        for rule in rules
        if rule.conditions
    )


def _evaluate_rules(
    fuzzified: dict[str, dict[str, float]],
    rules: tuple[_CompiledRule, ...],
) -> dict[str, dict[str, float]]:
    """各ルールを評価し、出力変数の集合ごとの活性化度を求める.

    AND は最小値、OR は最大値を発火強度とする。条件の変数が入力に無いルールは飛ばす。

    Returns:
        {出力変数名: {集合名: 活性化度}}
    """
    activations: dict[str, dict[str, float]] = {}

    for conditions, is_and, weight, out_var, out_set in rules:
        strength: float | None = None
        for variable, set_name in conditions:
            memberships = fuzzified.get(variable)
            if memberships is None:
                break
            mu = memberships.get(set_name, 0.0)
            if strength is None or (mu < strength if is_and else mu > strength):
                strength = mu
        else:
            if strength is None:
                continue
            # 同一出力集合に複数ルールが発火する場合は最大値を採用（最大推論法）
            set_activations = activations.setdefault(out_var, {})
            set_activations[out_set] = max(
                set_activations.get(out_set, 0.0), strength * weight
            )

    return activations


# ---------------------------------------------------------------------------
# デファジフィケーション（重心法）
# ---------------------------------------------------------------------------

_DEFUZZ_RESOLUTION = 200  # 数値積分の分解能


@dataclass(frozen=True, slots=True)
class _CentroidGrid:
    """発火した集合の組み合わせごとに決まる、数値積分のサンプル."""

    xs: np.ndarray
    # 発火した集合ごとの、xs でのメンバーシップ度。
    memberships: tuple[np.ndarray, ...]


class _CentroidDefuzzifier:
    """単一出力変数の重心法デファジフィケーション.

    サンプル点とメンバーシップ度は、発火した集合の組み合わせだけで決まる。
    そのため、初めて現れた組み合わせで計算して使い回す。
    """

    def __init__(self, mf_sets: dict[str, MembershipFunction]) -> None:
        """出力変数のメンバーシップ関数を受け取る."""
        self._mf_sets = mf_sets
        self._grids: dict[tuple[str, ...], _CentroidGrid | float] = {}

    def _build_grid(self, fired: tuple[str, ...]) -> _CentroidGrid | float:
        """積分のサンプルを作る. 範囲の幅が無ければ、重心となる値を返す."""
        ranges = [self._mf_sets[name].support_range() for name in fired]
        x_min = min(lo for lo, _ in ranges)
        x_max = max(hi for _, hi in ranges)
        if x_min >= x_max:
            return x_min
        step = (x_max - x_min) / _DEFUZZ_RESOLUTION
        xs = x_min + (np.arange(_DEFUZZ_RESOLUTION) + 0.5) * step
        return _CentroidGrid(
            xs, tuple(self._mf_sets[name].evaluate_array(xs) for name in fired)
        )

    def defuzzify(self, set_activations: dict[str, float]) -> float | None:
        """重心を返す. 発火した集合が無いか、面積がゼロなら None."""
        fired = tuple(
            name
            for name, activation in set_activations.items()
            if activation > 0.0 and name in self._mf_sets
        )
        if not fired:
            return None
        grid = self._grids.get(fired)
        if grid is None:
            grid = self._grids[fired] = self._build_grid(fired)
        if not isinstance(grid, _CentroidGrid):
            return grid

        mu_combined = np.minimum(grid.memberships[0], set_activations[fired[0]])
        for name, membership in zip(fired[1:], grid.memberships[1:], strict=True):
            mu_clipped = np.minimum(membership, set_activations[name])
            np.maximum(mu_combined, mu_clipped, out=mu_combined)

        area_sum = float(mu_combined.sum())
        if area_sum <= 0.0:
            return None
        return float(np.dot(grid.xs, mu_combined)) / area_sum


# ---------------------------------------------------------------------------
# FuzzyEngine（メインクラス）
# ---------------------------------------------------------------------------


class FuzzyEngine:
    """ファジィ推論エンジン.

    ルールセット（FuzzyRuleSet）をもとに、入力辞書から出力辞書を推論する。
    ルールセットは生成時に前計算する。後から `rule_set` を書き換えても推論に反映されない。

    Args:
        rule_set: ロード済みのルールセット
        default_output: 全ルール不発火時のデフォルト出力（省略時は空辞書）
    """

    def __init__(
        self,
        rule_set: FuzzyRuleSet,
        default_output: dict[str, float] | None = None,
    ) -> None:
        """初期化."""
        self.rule_set = rule_set
        self._default_output: dict[str, float] = default_output or {}
        self._variables = _compile_variables(rule_set.membership_functions)
        self._rules = _compile_rules(rule_set.rules)
        self._defuzzifiers = {
            name: _CentroidDefuzzifier(mf_sets)
            for name, mf_sets in rule_set.membership_functions.items()
        }

    @classmethod
    def from_json(
        cls,
        path: str | Path,
        default_output: dict[str, float] | None = None,
    ) -> FuzzyEngine:
        """JSON ファイルから FuzzyEngine を生成する.

        Args:
            path: JSON ファイルのパス
            default_output: 全ルール不発火時のデフォルト出力

        Returns:
            FuzzyEngine インスタンス
        """
        rule_set = FuzzyRuleSet.from_json(path)
        return cls(rule_set=rule_set, default_output=default_output)

    def infer(self, inputs: dict[str, float]) -> dict[str, float]:
        """ファジィ推論を実行し、デファジフィケーション結果を返す.

        処理の流れ:
        1. ファジフィケーション（入力値 → メンバーシップ度）
        2. ルール評価（メンバーシップ度 → 出力集合の活性化度）
        3. デファジフィケーション（活性化度 → スカラー出力値）
        4. 全ルール不発火時はデフォルト出力値を返す

        Args:
            inputs: {入力変数名: 数値}

        Returns:
            {出力変数名: 数値}
        """
        return self.infer_with_debug(inputs)[0]

    def infer_with_debug(
        self, inputs: dict[str, float]
    ) -> tuple[dict[str, float], dict[str, Any]]:
        """ファジィ推論を実行し、デバッグ情報も合わせて返す.

        Args:
            inputs: {入力変数名: 数値}

        Returns:
            (デファジフィケーション結果, デバッグ情報辞書)
        """
        fuzzified = _fuzzify(inputs, self._variables)
        activations = _evaluate_rules(fuzzified, self._rules)

        result: dict[str, float] = {}
        for out_var, set_activations in activations.items():
            defuzzifier = self._defuzzifiers.get(out_var)
            if defuzzifier is None:
                continue
            value = defuzzifier.defuzzify(set_activations)
            if value is not None:
                result[out_var] = value

        debug: dict[str, Any] = {
            "fuzzified": fuzzified,
            "activations": activations,
        }
        return result or dict(self._default_output), debug
