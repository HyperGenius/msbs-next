/* frontend/src/components/BottomNav.tsx */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useCallback, useEffect } from "react";
import { SignedIn, SignedOut } from "@clerk/nextjs";
import { AccountMenuButton } from "@/components/Avatar";
import { MAIN_NAV_ITEMS, MENU_NAV_ITEMS, isCurrentPage } from "@/components/navItems";
import { IconLayoutGrid, IconUser } from "@/components/icons/TablerIcons";

/** 下部ナビのボタンの見た目。今いるページは、色・下線・薄い背景で示す */
const navButtonClass = (isActive: boolean) =>
  `flex items-center justify-center flex-1 no-min-size border-b-[3px] transition-colors ${
    isActive
      ? "text-[#00ff41] border-[#00ff41] bg-[#00ff41]/[0.08]"
      : "text-[#00ff41]/60 border-transparent hover:text-[#00ff41]"
  }`;

const NAV_ICON_CLASS = "w-[27px] h-[27px]";

const MENU_ITEM_CLASS =
  "flex w-full items-center gap-3 min-h-11 px-3.5 text-sm text-[#00ff41] hover:bg-[#00ff41]/10 transition-colors";

/**
 * スマートフォン用の下部ナビ。PC では Header を使う。
 * アイコンだけを出すので、行き先の名前は aria-label で伝える。
 */
export default function BottomNav() {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const isMenuPage = MENU_NAV_ITEMS.some(({ href }) => isCurrentPage(pathname, href));

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === "Escape") setIsMenuOpen(false);
  }, []);

  useEffect(() => {
    if (isMenuOpen) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isMenuOpen, handleKeyDown]);

  return (
    <>
      {isMenuOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          onClick={() => setIsMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <nav
        aria-label="メインナビゲーション"
        className="fixed bottom-0 left-0 right-0 z-50 md:hidden flex h-[58px] bg-[#050505] border-t-2 border-[#00ff41]/30 font-mono"
      >
        {MAIN_NAV_ITEMS.map(({ href, label, Icon }) => {
          const isCurrent = isCurrentPage(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setIsMenuOpen(false)}
              aria-label={label}
              aria-current={isCurrent ? "page" : undefined}
              className={navButtonClass(isCurrent)}
            >
              <Icon className={NAV_ICON_CLASS} />
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          aria-label="メニュー"
          aria-expanded={isMenuOpen}
          aria-controls="bottom-nav-menu"
          className={navButtonClass(isMenuOpen || isMenuPage)}
        >
          <IconLayoutGrid className={NAV_ICON_CLASS} />
        </button>

        {/* 読み上げとキーボードの順番が、メニューのボタンの次になるように置く */}
        {isMenuOpen && (
          <div
            id="bottom-nav-menu"
            className="absolute right-1.5 bottom-full mb-1.5 w-[210px] p-1 bg-[#0a0a0a] border-2 border-[#00ff41]/50"
          >
            {MENU_NAV_ITEMS.map(({ href, label, Icon }) => {
              const isCurrent = isCurrentPage(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setIsMenuOpen(false)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`${MENU_ITEM_CLASS} ${isCurrent ? "bg-[#00ff41]/[0.08] font-bold" : ""}`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {label}
                </Link>
              );
            })}
            <div className="border-t border-[#00ff41]/25">
              <SignedIn>
                <AccountMenuButton className={MENU_ITEM_CLASS} />
              </SignedIn>
              <SignedOut>
                <Link href="/sign-in" onClick={() => setIsMenuOpen(false)} className={MENU_ITEM_CLASS}>
                  <IconUser className="w-5 h-5 shrink-0" />
                  ログイン
                </Link>
              </SignedOut>
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
