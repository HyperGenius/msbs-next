import { IconX } from "@/components/icons/TablerIcons";

interface CloseButtonProps {
  onClick: () => void;
  className?: string;
}

/** モーダルを閉じる「×」。どの画面でも同じ見た目にする */
export default function CloseButton({ onClick, className = "" }: CloseButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 inline-flex items-center justify-center w-11 h-11 text-gray-400 hover:text-white transition-colors ${className}`}
      aria-label="閉じる"
    >
      <IconX className="w-6 h-6" />
    </button>
  );
}
