/** 価格と、購入した後の残高 */
export default function PriceSummary({ credits, price }: { credits: number; price: number }) {
  const remaining = credits - price;
  return (
    <div className="mb-3 px-3 py-2 bg-[#0a0a0a] border border-[#00ff41]/20 text-sm font-mono">
      <div className="flex justify-between">
        <span className="text-[#00ff41]/50">価格</span>
        <span className="text-[#ffb000]">{price.toLocaleString()} C</span>
      </div>
      <div className="flex justify-between">
        <span className="text-[#00ff41]/50">購入後の残高</span>
        <span className={`font-bold ${remaining >= 0 ? "text-[#00ff41]" : "text-red-400"}`}>
          {remaining.toLocaleString()} C{remaining >= 0 && " ✓"}
        </span>
      </div>
    </div>
  );
}
