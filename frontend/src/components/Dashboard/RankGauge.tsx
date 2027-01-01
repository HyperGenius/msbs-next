import { getRankColor } from "@/utils/rankUtils";

const RANKS = ["E", "D", "C", "B", "A", "S"];

/** ランクを6段階の横棒と文字で表す */
export default function RankGauge({ label, rank }: { label: string; rank: string }) {
  const level = RANKS.indexOf(rank) + 1;
  return (
    <div className="flex items-center gap-3 h-9">
      <dt className="w-[4.5em] shrink-0 text-sm text-gray-300">{label}</dt>
      <dd className={`flex flex-1 items-center gap-3 ${getRankColor(rank)}`}>
        <span aria-hidden="true" className="flex flex-1 gap-1">
          {RANKS.map((step, index) => (
            <span key={step} className={`h-3 flex-1 ${index < level ? "bg-current" : "bg-white/10"}`} />
          ))}
        </span>
        <span className="w-4 text-center text-lg font-bold">{rank}</span>
      </dd>
    </div>
  );
}
