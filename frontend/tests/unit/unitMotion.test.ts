import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createModelSkeleton, getModelGeometry, getRootBones } from "@/components/BattleViewer/models/buildGeometry";
import { DOM_MODEL } from "@/components/BattleViewer/models/dom";
import { GM_MODEL } from "@/components/BattleViewer/models/gm";
import { GM_SNIPER_CUSTOM_MODEL } from "@/components/BattleViewer/models/gm_sniper_custom";
import { buildLoadout, getMuzzleOffset } from "@/components/BattleViewer/models/loadout";
import { getJoints } from "@/components/BattleViewer/models/joints";
import { applyArmPose, computePose, type MotionState, type Pose, type PoseAction } from "@/components/BattleViewer/models/pose";
import { getBattleSnapshot, type SnapshotCache } from "@/components/BattleViewer/hooks/useBattleSnapshot";
import { collectUnitActions, getUnitMotion, type UnitAction } from "@/components/BattleViewer/utils/unitMotion";
import { MODEL_BASE_HEIGHT } from "@/components/BattleViewer/utils/modelScale";
import {
    buildMeleeClashScenario,
    buildMotionScenario,
    buildSkirmishScenario,
    buildStepScenario,
} from "@/components/BattleViewer/__stories__/battleScenarioFixtures";
import { WEAPONS } from "@/components/BattleViewer/__stories__/battleLogFixtures";

const IDLE: MotionState = { gait: "idle", forward: 0, side: 0, phase: 0, actions: [] };
const MOVING = { velocity: { x: 60, y: 0, z: 0 }, heading: 0, isBoosting: false, travelledM: 20 };

function motionOf(overrides: Partial<Parameters<typeof getUnitMotion>[0]> = {}) {
    return getUnitMotion({ state: MOVING, model: GM_MODEL, environment: "GROUND", currentTimestamp: 1, ...overrides });
}

function action(kind: PoseAction["kind"], elapsed: number, arm: PoseAction["arm"] = "RIGHT_ARM"): PoseAction {
    return { kind, elapsed, arm };
}

describe("getUnitMotion の移動", () => {
    it.each([
        ["GROUND", "walk"],
        ["COLONY", "walk"],
        ["FOREST", "walk"],
        ["SPACE", "float"],
        ["UNDERWATER", "float"],
    ])("%s では %s になる", (environment, gait) => {
        expect(motionOf({ environment }).gait).toBe(gait);
    });

    it("ドムと、脚を失った機体は地上でも歩かない", () => {
        expect(motionOf({ model: DOM_MODEL }).gait).toBe("hover");
        expect(motionOf({ missingParts: ["LEFT_LEG"] }).gait).toBe("hover");
        expect(motionOf({ missingParts: ["LEFT_ARM"] }).gait).toBe("walk");
    });

    it("胴体の向きと移動方向の差から、前進・後退・右への移動を分ける", () => {
        expect(motionOf().forward).toBeCloseTo(1);
        expect(motionOf({ state: { ...MOVING, heading: 180 } }).forward).toBeCloseTo(-1);
        const strafe = motionOf({ state: { ...MOVING, heading: -90 } });
        expect(strafe.forward).toBeCloseTo(0);
        expect(strafe.side).toBeCloseTo(1);
    });

    it("止まっていれば待機、ブースト中はブーストになる", () => {
        expect(motionOf({ state: { ...MOVING, velocity: undefined } }).gait).toBe("idle");
        expect(motionOf({ state: { ...MOVING, velocity: { x: 1, y: 0, z: 0 } } }).gait).toBe("idle");
        expect(motionOf({ state: { ...MOVING, isBoosting: true } }).gait).toBe("boost");
        expect(motionOf({ state: { ...MOVING, isBoosting: true, velocity: undefined } }).forward).toBe(1);
    });

    it("ステップ中は、環境やブーストによらずステップになる", () => {
        const state = { ...MOVING, isStepping: true };
        expect(motionOf({ state }).gait).toBe("step");
        expect(motionOf({ state, environment: "SPACE" }).gait).toBe("step");
        expect(motionOf({ state: { ...state, isBoosting: true } }).gait).toBe("step");
    });
});

describe("歩幅", () => {
    it("1 歩で進む距離が、足の開きとほぼ同じになる", () => {
        const sceneScale = 0.05;
        const cyclesPerM = motionOf({ state: { ...MOVING, travelledM: 1 } }).phase / (Math.PI * 2);
        const stepRatio = (0.5 / cyclesPerM) * (sceneScale / MODEL_BASE_HEIGHT);

        const { RIGHT_LEG } = computePose({ ...IDLE, gait: "walk", forward: 1, phase: Math.PI / 2 }).rotations;
        const swingRad = (Math.abs(RIGHT_LEG[2]) * Math.PI) / 180;
        const footSpreadRatio = 2 * getJoints(GM_MODEL).hip[1] * Math.sin(swingRad);

        expect(Math.abs(stepRatio / footSpreadRatio - 1)).toBeLessThan(0.15);
    });
});

describe("getUnitMotion の攻撃と被弾", () => {
    const at = (timestamp: number, kind: UnitAction["kind"] = "shoot"): UnitAction => ({ timestamp, kind, arm: "RIGHT_ARM" });

    it("連射では、時刻が最も近い攻撃だけを使う", () => {
        const { actions } = motionOf({ actions: [at(0.6), at(1.1), at(1.5)], currentTimestamp: 1 });
        expect(actions).toHaveLength(1);
        expect(actions[0].elapsed).toBeCloseTo(-0.1);
    });

    it("攻撃の途中でも被弾の動きを重ねる。未来の被弾は使わない", () => {
        const kinds = (currentTimestamp: number) =>
            motionOf({ actions: [at(1), at(1.1, "hit")], currentTimestamp }).actions.map(({ kind }) => kind);
        expect(kinds(1)).toEqual(["shoot"]);
        expect(kinds(1.2)).toEqual(["shoot", "hit"]);
        expect(kinds(3)).toEqual([]);
    });
});

describe("collectUnitActions", () => {
    it("射撃と格闘を武器で分け、被弾は相手に付ける", () => {
        const { logs, player, enemies } = buildSkirmishScenario();
        const actions = collectUnitActions(logs, [player, ...enemies]);
        const own = actions.get(player.id)!;
        expect(own.find(({ timestamp }) => timestamp === 1)).toMatchObject({ kind: "shoot", arm: "RIGHT_ARM" });
        // サーベルは 2 番目の武器なので左手に持つ
        expect(own.find(({ timestamp, kind }) => timestamp === 4.5 && kind === "melee")?.arm).toBe("LEFT_ARM");
        expect(actions.get(enemies[0].id)).toContainEqual({ timestamp: 1, kind: "hit", arm: "RIGHT_ARM" });
        // 1.5 秒は外れた攻撃なので、自機は被弾しない
        expect(own.some(({ timestamp, kind }) => timestamp === 1.5 && kind === "hit")).toBe(false);
    });

    it("鍔迫り合いでは両機が斬りかかる", () => {
        const { logs, player, enemies } = buildMeleeClashScenario();
        const actions = collectUnitActions(logs, [player, ...enemies]);
        for (const { id } of [player, enemies[0]]) {
            expect(actions.get(id)!.find(({ timestamp }) => timestamp === 2)?.kind).toBe("melee");
        }
    });
});

describe("computePose", () => {
    it("待機では、どの部位も動かさない", () => {
        const { rotations, lift } = computePose(IDLE);
        expect(Object.values(rotations).flat().every((deg) => Math.abs(deg) === 0)).toBe(true);
        expect(lift).toBe(0);
    });

    it("歩行では両脚を逆に振り、後退では足の運びが逆になる", () => {
        const walk = computePose({ ...IDLE, gait: "walk", forward: 1, phase: Math.PI / 2 }).rotations;
        const back = computePose({ ...IDLE, gait: "walk", forward: -1, phase: Math.PI / 2 }).rotations;
        expect(walk.RIGHT_LEG[2]).toBeGreaterThan(20);
        expect(walk.LEFT_LEG[2]).toBeCloseTo(-walk.RIGHT_LEG[2]);
        expect(back.RIGHT_LEG[2]).toBeCloseTo(-walk.RIGHT_LEG[2]);
        expect(walk.TORSO[2]).toBeLessThan(0);
        expect(back.TORSO[2]).toBeGreaterThan(0);
    });

    it.each(["float", "hover", "boost"] as const)("%s では、進んだ距離で脚が動かない", (gait) => {
        const legs = (phase: number) => computePose({ ...IDLE, gait, forward: 1, phase }).rotations.RIGHT_LEG;
        expect(legs(1)).toEqual(legs(2));
    });

    it("格闘は振りかぶってから振り下ろし、終わると元に戻る", () => {
        const arm = (elapsed: number) => computePose({ ...IDLE, actions: [action("melee", elapsed)] }).rotations.RIGHT_ARM[2];
        expect(arm(-0.1)).toBeGreaterThan(60);
        expect(arm(0.1)).toBeLessThan(-40);
        expect(arm(0.9)).toBeCloseTo(0);
    });

    it("動きを抑えるときは、足踏みと反動を止めて傾きを残す", () => {
        const walk = (phase: number) => computePose({ ...IDLE, gait: "walk", forward: 1, phase }, true).rotations;
        expect(walk(1)).toEqual(walk(2));
        expect(walk(1).TORSO[2]).toBeLessThan(0);
        const shoot = (elapsed: number) => computePose({ ...IDLE, actions: [action("shoot", elapsed)] }, true);
        expect(shoot(0.05)).toEqual(shoot(0));
        expect(computePose({ ...IDLE, actions: [action("hit", 0.05)] }, true)).toEqual(computePose(IDLE));
    });
});

describe("両手持ち", () => {
    const TWO_HANDED = { ...IDLE, holdsWithBothHands: true };
    const weapons = [WEAPONS.SNIPER_RIFLE, WEAPONS.SPRAY_GUN];
    const model = GM_SNIPER_CUSTOM_MODEL;

    /** 左手から、右手の銃の軸までの距離を返す。 */
    function gapToRifle(pose: Pose): number {
        const mount = buildLoadout(model, { weapons })[0].matrix;
        const [grip, muzzle] = [0, 0.8].map((x) =>
            applyArmPose(model, pose, "RIGHT_ARM", new THREE.Vector3(x, 0, 0).applyMatrix4(mount)),
        );
        const hand = applyArmPose(model, pose, "LEFT_ARM", new THREE.Vector3(...model.mounts!.leftHand!));
        return new THREE.Line3(grip, muzzle).closestPointToPoint(hand, true, new THREE.Vector3()).distanceTo(hand);
    }

    it.each([
        ["抱えるとき", []],
        ["撃つとき", [action("shoot", 0)]],
    ])("%s、左手が銃に届く", (_, actions) => {
        expect(gapToRifle(computePose({ ...TWO_HANDED, actions }))).toBeLessThan(0.06);
    });

    it("撃つ瞬間の銃口は、正面を向く", () => {
        const pose = computePose({ ...TWO_HANDED, actions: [action("shoot", 0)] });
        expect(pose.rotations.TORSO[1] + pose.rotations.RIGHT_ARM[1]).toBeCloseTo(0);
    });

    it("右腕が両手持ちで、両腕があるときだけ両手で持つ", () => {
        expect(motionOf({ weapons }).holdsWithBothHands).toBe(true);
        expect(motionOf({ weapons, missingParts: ["LEFT_ARM"] }).holdsWithBothHands).toBe(false);
        expect(motionOf({ weapons: [WEAPONS.BEAM_RIFLE] }).holdsWithBothHands).toBe(false);
    });
});

describe("ステップの姿勢と噴射", () => {
    it.each([
        ["前", 1, 0, 0],
        ["右", 0, 1, 90],
        ["左", 0, -1, -90],
        ["後ろ", -1, 0, 180],
    ])("%sへ動くとき、その向きへ押す噴射を出す", (_, forward, side, thrustDeg) => {
        expect(computePose({ ...IDLE, gait: "step", forward, side }).thrustDeg).toBeCloseTo(thrustDeg);
    });

    it("動く側へ上体を倒す", () => {
        const torso = (forward: number, side: number) => computePose({ ...IDLE, gait: "step", forward, side }).rotations.TORSO;
        expect(torso(0, 1)[0]).toBeGreaterThan(0);
        expect(torso(0, -1)[0]).toBeLessThan(0);
        expect(torso(1, 0)[2]).toBeLessThan(0);
        expect(torso(-1, 0)[2]).toBeGreaterThan(0);
    });

    it("噴射は、ブーストでは背中から出し、ほかの動きでは出さない", () => {
        const thrustOf = (gait: MotionState["gait"]) => computePose({ ...IDLE, gait, forward: -1 }).thrustDeg;
        expect(thrustOf("boost")).toBe(0);
        expect(thrustOf("walk")).toBeUndefined();
        expect(thrustOf("hover")).toBeUndefined();
    });

    it("シナリオのログから、動く向きが決まる", () => {
        const { logs, player, enemies } = buildStepScenario();
        const at = (name: string, t: number) => {
            const unit = [player, ...enemies].find(({ id }) => id === name)!;
            return motionOf({ state: getBattleSnapshot(unit.id, unit, logs, t) });
        };
        expect(at(player.id, 2.5)).toMatchObject({ gait: "step", side: -1 });
        expect(at("story-step-right", 2.5).side).toBeCloseTo(1);
        expect(at("story-step-lunge", 2.5).forward).toBeCloseTo(1);
        expect(at("story-step-backstep", 2.5).forward).toBeCloseTo(-1);
        expect(at(player.id, 2.3).gait).toBe("idle");
        expect(at(player.id, 2.7).gait).toBe("idle");
    });
});

describe("姿勢と銃口", () => {
    const unit = { weapons: [WEAPONS.BEAM_RIFLE, WEAPONS.MACHINE_GUN] };

    it.each([
        ["RIGHT_ARM", WEAPONS.BEAM_RIFLE, "boost"],
        ["LEFT_ARM", WEAPONS.MACHINE_GUN, "walk"],
    ] as const)("%s の銃口の計算が、骨で動かした銃口と一致する", (arm, weapon, gait) => {
        const pose = computePose({ gait, forward: 0.8, side: 0.6, phase: 1, actions: [action("shoot", 0.1, arm)] });
        const gear = buildLoadout(GM_MODEL, unit);
        const mesh = new THREE.SkinnedMesh(getModelGeometry(GM_MODEL, gear));
        const skeleton = createModelSkeleton(GM_MODEL);
        mesh.add(...getRootBones(skeleton));
        mesh.bind(skeleton, new THREE.Matrix4());
        const bone = mesh.getObjectByName(arm)!;
        mesh.updateMatrixWorld(true);
        const local = bone.worldToLocal(new THREE.Vector3(...Object.values(getMuzzleOffset(GM_MODEL, unit, weapon)!)));

        skeleton.bones.forEach(({ name, rotation }) => {
            const [x, y, z] = pose.rotations[name as PoseAction["arm"]].map(THREE.MathUtils.degToRad);
            rotation.set(x, y, z);
        });
        mesh.position.y = pose.lift;
        mesh.updateMatrixWorld(true);
        const expected = bone.localToWorld(local);
        const muzzle = getMuzzleOffset(GM_MODEL, unit, weapon, 0, pose)!;
        expect(expected.distanceTo(new THREE.Vector3(muzzle.x, muzzle.y, muzzle.z))).toBeLessThan(1e-6);
    });
});

describe("シークと巻き戻し", () => {
    it("通し再生と、直接その時刻へ移動したときで、同じ姿勢になる", () => {
        const { logs, player, enemies } = buildMotionScenario();
        const units = [player, ...enemies];
        const actions = collectUnitActions(logs, units);
        const cache: SnapshotCache = new Map();
        const poseAt = (unit: (typeof units)[number], t: number, snapshotCache?: SnapshotCache) =>
            computePose(
                getUnitMotion({
                    state: getBattleSnapshot(unit.id, unit, logs, t, snapshotCache),
                    model: GM_MODEL,
                    environment: "GROUND",
                    actions: actions.get(unit.id),
                    currentTimestamp: t,
                }),
            );
        const times = Array.from({ length: 80 }, (_, i) => i / 10);
        // 最後まで再生してから、途中へ戻す
        for (const t of [...times, 3.2, 1.1, 5]) {
            for (const unit of units) expect(poseAt(unit, t, cache)).toEqual(poseAt(unit, t));
        }
    });

    it("歩いた距離は、止まらずに増え続ける", () => {
        const { logs, enemies } = buildMotionScenario();
        const travelled = [1, 1.3, 1.5, 2.2].map((t) => getBattleSnapshot(enemies[0].id, enemies[0], logs, t).travelledM);
        [40, 52, 60, 88].forEach((expected, i) => expect(travelled[i]).toBeCloseTo(expected));
    });
});
