/* frontend/src/components/GameTitle.tsx */

/** ゲーム名。常には出さず、起動画面とログイン画面にだけ出す */
export default function GameTitle() {
  return (
    <h1 className="text-center text-2xl sm:text-4xl font-bold font-mono uppercase tracking-wider text-[#00ff41]">
      MSBS-Next Simulator
    </h1>
  );
}
