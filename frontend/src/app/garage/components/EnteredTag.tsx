/** 出撃を登録した機体の印 */
export default function EnteredTag({ className = "" }: { className?: string }) {
  return <span className={`px-1.5 font-bold bg-[#ffb000] text-black ${className}`}>出撃登録中</span>;
}
