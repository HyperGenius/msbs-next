import type { Team } from "@/types/battle";

/** チームの最大人数。 */
export const TEAM_MAX_MEMBERS = 3;
// 1人だけのチームは、READY にしてもエントリーできない。
const TEAM_MIN_MEMBERS = 2;

/** チームエントリーができない理由。複数あれば、先に解消するものを返す。できるなら null。 */
export function getEntryBlockReason(team: Team, isOwner: boolean, hasMobileSuits: boolean): string | null {
  if (!isOwner) return "エントリーできるのはリーダーだけです";
  const shortage = TEAM_MIN_MEMBERS - team.members.length;
  if (shortage > 0) return `メンバーがあと${shortage}名必要です`;
  if (team.status !== "READY") {
    const waiting = team.members.filter((member) => !member.is_ready).length;
    return waiting > 0 ? `あと${waiting}名の READY 待ち` : "READY 待ち";
  }
  if (!hasMobileSuits) return "出撃できる機体がありません";
  return null;
}

/** フレンドを招待できない理由。できるなら null。 */
export function getInviteBlockReason(team: Team, isOwner: boolean, invitableCount: number): string | null {
  if (!isOwner) return "招待できるのはリーダーだけです";
  if (team.members.length >= TEAM_MAX_MEMBERS) return "チームは満員です";
  if (invitableCount === 0) return "招待できるフレンドがいません";
  return null;
}
