/* frontend/src/components/BattleViewer/hooks/useBattleSnapshot.ts */

import { BattleLog, MobileSuit } from "@/types/battle";
import { DEFAULT_BOOST_EN_COST, DEFAULT_EN_RECOVERY, DEFAULT_MAX_EN, EN_SHORTAGE_REASON_CODES } from "../utils";
import { WarningType } from "../types";

/** 浮動小数点数の誤差許容値（タイムスタンプ比較用） */
const TIMESTAMP_EPSILON = 1e-9;

/**
 * 物理補間（velocity外挿）を適用する最大時間（秒）。
 * MOVE ログは残距離が MOVE_LOG_MIN_DIST 未満になると出力されなくなるため、
 * 停止・撃破後は velocity_snapshot が更新されないまま古い速度ベクトルが残り続ける。
 * dt に上限を設けないと、そのまま停止/撃破後も古い速度で位置を外挿し続けてしまい、
 * 戦闘終盤ほど実際の位置から大きくズレた場所に照準線・攻撃ラインが表示される
 * （BattleViewerで照準線が無関係な方向を指す不具合の原因）。
 */
const MAX_VELOCITY_EXTRAPOLATION_SECONDS = 1.0;

/** 角度を最短回転方向で線形補間する（度数法） */
function lerpAngle(from: number, to: number, t: number): number {
    // 負の数の % は負を返すため、360 を足してから割り直す
    const diff = ((((to - from + 180) % 360) + 360) % 360) - 180;
    return from + diff * t;
}

/** 高さの差を除いた距離を返す。 */
function horizontalDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
    return Math.hypot(b.x - a.x, b.z - a.z);
}

export interface UnitSnapshot {
    pos: { x: number; y: number; z: number };
    hp: number;
    en: number;
    ammo: Record<string, number>;
    warnings: WarningType[];
    /** 現在の胴体向き（度数法）— BattleViewer向き矢印表示用 */
    heading?: number;
    /** 現在のターゲットMS ID — BattleViewer照準線・ハイライト表示用 */
    targetId?: string;
    /** 射撃の制圧を受けている（SUPPRESSED〜SUPPRESSION_END の間）とき true */
    isSuppressed: boolean;
    /** ブーストダッシュ中のとき true */
    isBoosting: boolean;
    /** 回避ステップ・踏み込み・バックステップで動いている間は true */
    isStepping: boolean;
    /** 今の速度（m/s）。直近の記録が古いときは、止まっているとみなして undefined */
    velocity?: { x: number; y: number; z: number };
    /** 戦闘開始から移動した距離（m）。歩行の足の運びを、進んだ距離に合わせるのに使う */
    travelledM: number;
}

/**
 * getBattleSnapshot の差分更新用キャッシュエントリ。
 * 「前回どこまでログを読んだか（nextIndex）」と「その時点の状態」を保持し、
 * 再生が進む（currentTimestamp が増える）限りは続きからのみ走査すればよいようにする。
 */
interface SnapshotCacheEntry {
    /** このエントリがどの logs 配列に対して計算されたものか（バトルが変われば作り直す） */
    logs: BattleLog[];
    /** 直近に計算した currentTimestamp */
    timestamp: number;
    /** 次に走査すべき logs のインデックス（このインデックスより前は処理済み） */
    nextIndex: number;
    pos: { x: number; y: number; z: number };
    hp: number;
    /** 旧ログ用の EN（en_cost 減算方式）。enRecord がある場合は使わない */
    en: number;
    /** 直近の details.en の記録。null のときは旧ログとして en をそのまま使う */
    enRecord: { en: number; timestamp: number } | null;
    /** BOOST_START〜BOOST_END の間は true（EN が回復せず boost_en_cost で減る） */
    isBoosting: boolean;
    /** 今のステップが終わる時刻（秒）。ステップしていないときは undefined */
    stepUntil?: number;
    /** SUPPRESSED〜SUPPRESSION_END の間は true。撃破されたら false に戻す */
    isSuppressed: boolean;
    ammo: Record<string, number>;
    heading?: number;
    prevHeadingTs?: number;
    unitTargetId?: string;
    lastVelocity?: { x: number; y: number; z: number };
    lastVelocityPos?: { x: number; y: number; z: number };
    lastVelocityTs?: number;
    /** 直近の position_snapshot までに移動した距離（m） */
    travelledM: number;
    /** 直近（currentTimestamp以下）の自ユニットのATTACK発生時刻。クールダウン判定用（未攻撃時は -Infinity） */
    lastAttackTimestamp: number;
}

/** targetId（+任意のサフィックス）ごとに SnapshotCacheEntry を保持するキャッシュ */
export type SnapshotCache = Map<string, SnapshotCacheEntry>;

function createInitialEntry(initialMs: MobileSuit, logs: BattleLog[]): SnapshotCacheEntry {
    const ammo: Record<string, number> = {};
    initialMs.weapons.forEach(weapon => {
        if (weapon.max_ammo !== null && weapon.max_ammo !== undefined) {
            ammo[weapon.id] = weapon.max_ammo;
        }
    });
    return {
        logs,
        timestamp: -Infinity,
        nextIndex: 0,
        pos: initialMs.position,
        hp: initialMs.max_hp, // 戦闘開始時は満タンと仮定
        en: initialMs.max_en || DEFAULT_MAX_EN,
        enRecord: null,
        isBoosting: false,
        isSuppressed: false,
        travelledM: 0,
        ammo,
        // 未攻撃時に 0 を使うと、戦闘開始直後（currentTimestamp が小さい）でも
        // 「直近0秒に攻撃した」とみなされクールダウン警告が誤表示されるため、
        // 「まだ攻撃していない」ことを表す -Infinity で初期化する
        lastAttackTimestamp: -Infinity,
    };
}

/**
 * currentTimestamp 時点の EN 残量を返す。
 * 直近の details.en を基準に、通常時は en_recovery、ブースト中は boost_en_cost で経過秒ぶん増減させる。
 * バックエンドと同じく、ブースト中は回復しない。
 */
function estimateEn(entry: SnapshotCacheEntry, initialMs: MobileSuit, currentTimestamp: number): number {
    if (entry.enRecord === null) return entry.en;
    const elapsed = Math.max(0, currentTimestamp - entry.enRecord.timestamp);
    if (entry.isBoosting) {
        const boostCost = initialMs.boost_en_cost ?? DEFAULT_BOOST_EN_COST;
        return Math.max(0, entry.enRecord.en - boostCost * elapsed);
    }
    const maxEn = initialMs.max_en || DEFAULT_MAX_EN;
    const recovery = initialMs.en_recovery ?? DEFAULT_EN_RECOVERY;
    return Math.min(maxEn, entry.enRecord.en + recovery * elapsed);
}

// 現在のタイムスタンプ時点での情報を計算する関数（Hookではない）
//
// cache を渡すと「前回状態＋前回スキャン位置」を保持した差分更新になり、
// 再生が進行するだけ（currentTimestamp が単調増加するだけ）であれば
// 前回処理済みのログを読み直さずに続きから走査する（Issue #465）。
// cache を渡さない場合や、currentTimestamp が巻き戻った場合（シーク操作等）は
// 従来どおり先頭からの全走査で状態を再構築する。
// cacheKey 省略時は targetId をキーに使う（同一ユニットで複数の基準時刻を追う場合に指定する）。
export function getBattleSnapshot(
    targetId: string,
    initialMs: MobileSuit,
    logs: BattleLog[],
    currentTimestamp: number,
    cache?: SnapshotCache,
    cacheKey: string = targetId
): UnitSnapshot {
    const cached = cache?.get(cacheKey);
    const canResume =
        cached !== undefined &&
        cached.logs === logs &&
        currentTimestamp >= cached.timestamp - TIMESTAMP_EPSILON;
    const entry = canResume ? cached! : createInitialEntry(initialMs, logs);

    // 前回のスキャン位置（nextIndex）から続きを走査して状態を差分更新する
    for (let i = entry.nextIndex; i < logs.length; i++) {
        const log = logs[i];
        if (log.timestamp > currentTimestamp + TIMESTAMP_EPSILON) break;
        entry.nextIndex = i + 1;

        // 位置更新
        if (log.actor_id === targetId && log.position_snapshot) {
            entry.travelledM += horizontalDistance(entry.pos, log.position_snapshot);
            entry.pos = log.position_snapshot;
        }

        // velocity_snapshot を記録（ログ間の物理補間用）
        if (log.actor_id === targetId && log.velocity_snapshot) {
            entry.lastVelocity = log.velocity_snapshot;
            entry.lastVelocityPos = log.position_snapshot;
            entry.lastVelocityTs = log.timestamp;
        }

        // 向き更新（自ユニットのログに heading フィールドがあれば取得）
        // 旧形式のログは向きの無い行に null を持つ。null で上書きすると向き矢印が 0 度を指す
        if (log.actor_id === targetId && typeof log.heading === "number") {
            entry.heading = log.heading;
            entry.prevHeadingTs = log.timestamp;
        }

        // ターゲット更新（TARGET_SELECTION ログから現在のターゲットを追跡）
        if (log.actor_id === targetId && log.action_type === "TARGET_SELECTION" && log.target_id) {
            entry.unitTargetId = log.target_id;
        }

        // HP更新
        if (log.action_type === "DAMAGE" && log.actor_id === targetId && log.damage) {
            entry.hp -= log.damage;
        }
        if ((log.action_type === "ATTACK" || log.action_type === "MELEE_COMBO") && log.target_id === targetId && log.damage) {
            entry.hp -= log.damage;
        }

        // EN 残量の基準値: EN 消費ログ（ATTACK / MISS / BOOST_START / BOOST_END）の details.en（Issue #533）
        if (log.actor_id === targetId) {
            const recordedEn = log.details?.en;
            if (typeof recordedEn === "number") {
                entry.enRecord = { en: recordedEn, timestamp: log.timestamp };
            }
            if (log.action_type === "BOOST_START") entry.isBoosting = true;
            if (log.action_type === "BOOST_END") entry.isBoosting = false;
            if (log.action_type === "STEP") {
                const duration = log.details?.duration_sec;
                entry.stepUntil = log.timestamp + (typeof duration === "number" ? duration : 0);
            }
            if (log.action_type === "STEP_END") entry.stepUntil = undefined;
            if (log.action_type === "DESTROYED") {
                // 撃破のログは速度を持たない。直前の速度を残すと、撃破された位置から先へ動いて見える
                entry.stepUntil = undefined;
                entry.lastVelocity = undefined;
            }
            if (log.action_type === "SUPPRESSED") entry.isSuppressed = true;
            if (log.action_type === "SUPPRESSION_END" || log.action_type === "DESTROYED") entry.isSuppressed = false;
        }

        // リソース消費・クールダウン基準時刻の更新: log.weapon_id から実際に使用した武器を特定する
        // weapon_id が無い古いログについては後方互換のため先頭武器を使用したと仮定する
        if (log.action_type === "ATTACK" && log.actor_id === targetId) {
            entry.lastAttackTimestamp = log.timestamp;
            const weapon = log.weapon_id
                ? initialMs.weapons.find(w => w.id === log.weapon_id) ?? initialMs.weapons[0]
                : initialMs.weapons[0];
            if (weapon) {
                // details.en の無い旧ログのみ en_cost 減算で推定する
                if (weapon.en_cost && log.details?.en === undefined) {
                    entry.en = Math.max(0, entry.en - weapon.en_cost);
                }
                if (weapon.max_ammo && entry.ammo[weapon.id] !== undefined) {
                    entry.ammo[weapon.id] = Math.max(0, entry.ammo[weapon.id] - 1);
                }
            }
        }
    }
    entry.timestamp = currentTimestamp;

    // heading補間: 前後のheadingログの間を線形補間してスムーズな向き変化を実現する
    // entry.nextIndex より前は処理済み（=currentTimestamp以下）なので、未来側の探索は
    // そこから始めればよく、毎回先頭から探し直す必要はない
    let heading = entry.heading;
    if (heading !== undefined && entry.prevHeadingTs !== undefined) {
        for (let i = entry.nextIndex; i < logs.length; i++) {
            const log = logs[i];
            if (log.actor_id === targetId && typeof log.heading === "number") {
                const t = (currentTimestamp - entry.prevHeadingTs) / (log.timestamp - entry.prevHeadingTs);
                heading = lerpAngle(heading, log.heading, Math.max(0, Math.min(1, t)));
                break;
            }
        }
    }

    // 向きを記録していない古いログでは、移動方向を向いているとみなす
    if (heading === undefined && entry.lastVelocity && Math.hypot(entry.lastVelocity.x, entry.lastVelocity.z) > 0) {
        heading = (Math.atan2(entry.lastVelocity.z, entry.lastVelocity.x) * 180) / Math.PI;
    }

    // 物理補間: pos = prev_pos + velocity × dt（ログ間の滑らかな移動表示）
    // dt が MAX_VELOCITY_EXTRAPOLATION_SECONDS を超える場合は外挿を行わない
    // （撃破後など velocity_snapshot の更新が止まった場合に、古い速度ベクトルのまま
    // 無限に外挿されて実際の位置から大きくズレるのを防ぐ。この場合 pos は上のループで
    // 設定済みの最後の position_snapshot のままになる）
    let pos = entry.pos;
    let velocity: UnitSnapshot["velocity"];
    if (entry.lastVelocity && entry.lastVelocityTs !== undefined && entry.lastVelocityPos !== undefined) {
        // ステップは速いため、終わる時刻より先まで進めると、着地点を大きく通り過ぎる
        const until = Math.min(currentTimestamp, entry.stepUntil ?? Infinity);
        const dt = until - entry.lastVelocityTs;
        if (dt <= MAX_VELOCITY_EXTRAPOLATION_SECONDS) velocity = entry.lastVelocity;
        if (dt > 0 && dt <= MAX_VELOCITY_EXTRAPOLATION_SECONDS) {
            pos = {
                x: entry.lastVelocityPos.x + entry.lastVelocity.x * dt,
                y: entry.lastVelocityPos.y + entry.lastVelocity.y * dt,
                z: entry.lastVelocityPos.z + entry.lastVelocity.z * dt,
            };
        }
    }

    // 警告状態を判定（EN不足は3Dシーンではなく BattleOverlay のENゲージで示す、Issue #534）
    const warnings: WarningType[] = [];

    // 弾切れ: 第1武器の弾薬が0
    const firstWeapon = initialMs.weapons[0];
    if (firstWeapon && firstWeapon.max_ammo !== null && firstWeapon.max_ammo !== undefined) {
        if (entry.ammo[firstWeapon.id] === 0) {
            warnings.push('ammo');
        }
    }

    // クールダウン判定（簡易版：最後の攻撃から一定時間以内）
    // 注: より正確な実装には武器ごとのクールダウン追跡が必要
    // cool_down_turn を秒換算（1ターン = 0.1s）
    const cooldownSeconds = (firstWeapon?.cool_down_turn || 0) * 0.1;
    if (cooldownSeconds > 0 && currentTimestamp - entry.lastAttackTimestamp < cooldownSeconds) {
        warnings.push('cooldown');
    }

    if (cache) cache.set(cacheKey, entry);

    return {
        pos,
        hp: Math.max(0, entry.hp),
        en: estimateEn(entry, initialMs, currentTimestamp),
        ammo: { ...entry.ammo },
        warnings,
        heading,
        targetId: entry.unitTargetId,
        isSuppressed: entry.isSuppressed,
        isBoosting: entry.isBoosting,
        isStepping: entry.stepUntil !== undefined && currentTimestamp < entry.stepUntil - TIMESTAMP_EPSILON,
        velocity,
        travelledM: entry.travelledM + horizontalDistance(entry.pos, pos),
    };
}

/** details.reason_code から EN 不足イベント（ENゲージを点滅させるログ）かを判定する */
export function isEnShortageLog(log: BattleLog): boolean {
    const reasonCode = log.details?.reason_code;
    return typeof reasonCode === "string" && EN_SHORTAGE_REASON_CODES.has(reasonCode);
}

/**
 * (fromTimestamp, toTimestamp] の間にある最後の EN 不足イベントの時刻を返す。無ければ null。
 * enShortageTimestamps は昇順であること。
 */
export function findLatestEnShortageEvent(
    enShortageTimestamps: number[],
    fromTimestamp: number,
    toTimestamp: number
): number | null {
    for (let i = enShortageTimestamps.length - 1; i >= 0; i--) {
        const ts = enShortageTimestamps[i];
        if (ts > toTimestamp + TIMESTAMP_EPSILON) continue;
        return ts > fromTimestamp + TIMESTAMP_EPSILON ? ts : null;
    }
    return null;
}

/**
 * 指定タイムスタンプ時点でプレイヤーが索敵済みの敵MSのIDセットを返す。
 * バトルログから action_type === "DETECTION" かつ actor_id === playerId のエントリを収集する。
 * 索敵は永続的（一度発見したMSは以降も表示し続ける）。
 * 射線や発砲の露見が切れて見失った敵も、消さずに残す。
 */
export function getDetectedUnits(
    playerId: string,
    logs: BattleLog[],
    currentTimestamp: number
): Set<string> {
    const detected = new Set<string>();
    for (const log of logs) {
        if (log.timestamp > currentTimestamp + TIMESTAMP_EPSILON) break;
        if (log.action_type === "DETECTION" && log.actor_id === playerId && log.target_id) {
            detected.add(log.target_id);
        }
    }
    return detected;
}
