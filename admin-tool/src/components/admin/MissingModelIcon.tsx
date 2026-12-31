/** 3D モデルが無いことを示すアイコン。note が null なら何も出さない。 */
export function MissingModelIcon({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <span
      role="img"
      aria-label={note}
      title={note}
      className="mr-2 px-1 py-0.5 text-[10px] font-bold line-through border border-dashed border-[#ffb000]/60 text-[#ffb000]"
    >
      3D
    </span>
  );
}
