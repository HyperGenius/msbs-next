/* frontend/src/components/Header.tsx */
"use client";

import { SignedIn, SignedOut } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePilot } from "@/services/api";
import Avatar from "@/components/Avatar";
import { HEADER_NAV_ITEMS, isCurrentPage } from "@/components/navItems";
import { IconUser } from "@/components/icons/TablerIcons";

const ITEM_CLASS =
  "flex items-center gap-1.5 lg:gap-2 h-full px-2 lg:px-4 text-xs lg:text-sm whitespace-nowrap border-b-[3px] transition-colors";

/** PC 用の1行のナビ。スマートフォンには出さず、BottomNav を使う */
export default function Header() {
  const pathname = usePathname();
  const { pilot } = usePilot();

  return (
    <header className="hidden md:flex shrink-0 items-center justify-between gap-2 h-[60px] px-3 lg:px-8 bg-[#050505] border-b-2 border-[#00ff41]/30 font-mono">
      <nav aria-label="メインナビゲーション" className="flex h-full">
        {HEADER_NAV_ITEMS.map(({ href, label, Icon }) => {
          const isCurrent = isCurrentPage(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent ? "page" : undefined}
              className={`${ITEM_CLASS} ${
                isCurrent
                  ? "text-[#00ff41] border-[#00ff41] bg-[#00ff41]/[0.08]"
                  : "text-[#00ff41]/70 border-transparent hover:text-[#00ff41]"
              }`}
            >
              <Icon className="w-5 h-5 lg:w-[23px] lg:h-[23px] shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex h-full items-center gap-2 lg:gap-4">
        <SignedIn>
          {pilot && (
            <Link
              href="/pilot"
              aria-current={isCurrentPage(pathname, "/pilot") ? "page" : undefined}
              className="flex items-center gap-2 lg:gap-3.5 text-xs lg:text-sm whitespace-nowrap text-[#00ff41] hover:underline underline-offset-4"
            >
              <span>
                LV. <b className="text-[#ffb000]">{pilot.level}</b>
              </span>
              <span>
                SP <b className="text-[#ffb000]">{pilot.skill_points}</b>
              </span>
              <span>
                {/* タブレットの幅では1行に収まらないため、略して出す */}
                <span className="hidden lg:inline">CREDITS</span>
                <span className="lg:hidden">CR</span>{" "}
                <b className="text-[#ffb000]">{pilot.credits.toLocaleString()}</b>
              </span>
            </Link>
          )}
          <Avatar sizePx={36} />
        </SignedIn>
        <SignedOut>
          <Link href="/sign-in" className={`${ITEM_CLASS} border-transparent text-[#00f0ff] hover:text-[#00f0ff]/80`}>
            <IconUser className="w-5 h-5 shrink-0" />
            ログイン
          </Link>
        </SignedOut>
      </div>
    </header>
  );
}
