/* frontend/src/app/history/page.tsx */
import { Suspense } from "react";
import HistoryView from "./_components/HistoryView";

export default function HistoryPage() {
  return (
    // HistoryView は useSearchParams を使う。Suspense が無いとビルドに失敗する。
    <Suspense>
      <HistoryView />
    </Suspense>
  );
}
