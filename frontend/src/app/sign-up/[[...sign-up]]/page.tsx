"use client";

import Link from "next/link";
import {
  SciFiPanel,
  SciFiHeading,
  SciFiInput,
  SciFiButton,
} from "@/components/ui";
import { FactionCard } from "@/app/onboarding/_components/FactionCard";
import { BackgroundCard } from "@/app/onboarding/_components/BackgroundCard";
import { StatAllocationRow } from "@/app/onboarding/_components/StatAllocationRow";
import { ErrorBanner } from "@/app/onboarding/_components/ErrorBanner";
import { RegistrationHelp } from "@/app/onboarding/_components/RegistrationHelp";
import { RegistrationSummary } from "@/app/onboarding/_components/RegistrationSummary";
import { StepIndicator } from "@/app/onboarding/_components/StepIndicator";
import { BACKGROUNDS, STAT_KEYS } from "@/app/onboarding/_constants";
import { FACTION_LABELS } from "@/utils/blueprintCollection";
import { useSignUpFlow } from "./_hooks/useSignUpFlow";
import {
  PHASE_LABELS,
  themeTextClass,
  themeLabelClass,
  themeBorderBgClass,
} from "./_constants";
import { IconMedal2, IconPlayerPlayFilled, IconSettings } from "@/components/icons/TablerIcons";

export default function SignUpPage() {
  const {
    isLoaded,
    router,
    phase,
    setPhase,
    faction,
    setFaction,
    email,
    setEmail,
    username,
    setUsername,
    password,
    setPassword,
    otpCode,
    setOtpCode,
    pilotName,
    setPilotName,
    selectedBackground,
    setSelectedBackground,
    bonusAllocation,
    remainingPoints,
    enrollmentComplete,
    enrollmentUnitName,
    error,
    setError,
    isSubmitting,
    themeVariant,
    resumedAtPhase3,
    handlePhase1Next,
    handlePhase2Submit,
    handlePhase3Verify,
    handleBonusChange,
    handlePhase4Next,
    handlePhase5Submit,
  } = useSignUpFlow();

  if (!isLoaded) {
    return (
      <div className="min-h-full bg-[#050505] flex items-center justify-center font-mono">
        <p className="text-[#00ff41]/60 animate-pulse">LOADING SYSTEM...</p>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#050505] flex items-center justify-center px-4 py-12 font-mono">
      <div className="w-full max-w-2xl">
        <SciFiPanel
          variant={phase === 1 ? "accent" : themeVariant}
          chiseled
          className="p-6 sm:p-8"
        >
          <div className="space-y-8">
            {/* ─── ヘッダー ─── */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <SciFiHeading
                  level={1}
                  variant={phase === 1 ? "accent" : themeVariant}
                  className="text-2xl sm:text-3xl"
                >
                  ENLISTMENT
                </SciFiHeading>
                <RegistrationHelp />
              </div>
              <StepIndicator
                currentStep={phase}
                labels={PHASE_LABELS}
                variant={phase === 1 ? "accent" : themeVariant}
              />
            </div>

            {/* ─── Phase 1: 勢力選択 ─── */}
            {phase === 1 && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FactionCard
                    faction="FEDERATION"
                    label="地球連邦軍"
                    mobilesuit="RGM-79T GM Trainer"
                    isSelected={faction === "FEDERATION"}
                    onSelect={setFaction}
                  />
                  <FactionCard
                    faction="ZEON"
                    label="ジオン公国軍"
                    mobilesuit="MS-06T Zaku II Trainer"
                    isSelected={faction === "ZEON"}
                    onSelect={setFaction}
                  />
                </div>

                <ErrorBanner message={error} />

                <div className="flex justify-end">
                  <SciFiButton
                    icon={<IconPlayerPlayFilled className="w-[1em] h-[1em]" />}
                    variant="accent"
                    size="lg"
                    onClick={handlePhase1Next}
                    disabled={!faction}
                  >
                    NEXT
                  </SciFiButton>
                </div>
              </div>
            )}

            {/* ─── Phase 2: メールアドレス・パスワード ─── */}
            {phase === 2 && (
              <div className="space-y-6">
                <SciFiInput
                  label="メールアドレス"
                  variant={themeVariant}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pilot@example.com"
                  disabled={isSubmitting}
                />

                <SciFiInput
                  label="ユーザー名"
                  variant={themeVariant}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="amuro_ray"
                  disabled={isSubmitting}
                  helpText="3〜32文字の半角英数字・アンダースコア・ハイフン"
                />

                <SciFiInput
                  label="パスワード"
                  variant={themeVariant}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={isSubmitting}
                  helpText="8文字以上"
                />

                <div id="clerk-captcha" />

                <ErrorBanner message={error} />

                <div className="flex gap-3">
                  <SciFiButton
                    icon={<IconPlayerPlayFilled className="w-[1em] h-[1em] -scale-x-100" />}
                    variant="secondary"
                    size="lg"
                    onClick={() => { setPhase(1); setError(null); }}
                    className="shrink-0 !px-4"
                  >
                    BACK
                  </SciFiButton>
                  <SciFiButton
                    variant={themeVariant}
                    size="lg"
                    onClick={handlePhase2Submit}
                    disabled={isSubmitting || !email.trim() || !username.trim() || !password}
                    className="flex-1 whitespace-nowrap !px-3"
                  >
                    {isSubmitting ? "送信中..." : "認証コードを送る"}
                  </SciFiButton>
                </div>
              </div>
            )}

            {/* ─── Phase 3: OTP 検証 ─── */}
            {phase === 3 && (
              <div className="space-y-6">
                <SciFiInput
                  label="メールに届いた認証コード"
                  variant={themeVariant}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  maxLength={6}
                  disabled={isSubmitting}
                />

                <ErrorBanner message={error} />

                <div className="flex gap-3">
                  {!resumedAtPhase3.current && (
                    <SciFiButton
                      icon={<IconPlayerPlayFilled className="w-[1em] h-[1em] -scale-x-100" />}
                      variant="secondary"
                      size="lg"
                      onClick={() => { setPhase(2); setError(null); }}
                      className="shrink-0 !px-4"
                    >
                      BACK
                    </SciFiButton>
                  )}
                  <SciFiButton
                    variant={themeVariant}
                    size="lg"
                    onClick={handlePhase3Verify}
                    disabled={isSubmitting || !otpCode.trim()}
                    className="flex-1 whitespace-nowrap !px-3"
                  >
                    {isSubmitting ? "認証中..." : "認証する"}
                  </SciFiButton>
                </div>
              </div>
            )}

            {/* ─── Phase 4: パイロット情報入力 ─── */}
            {phase === 4 && (
              <div className="space-y-6">
                <SciFiInput
                  label="パイロット名"
                  variant={themeVariant}
                  value={pilotName}
                  onChange={(e) => setPilotName(e.target.value)}
                  placeholder="例: Amuro Ray"
                  minLength={2}
                  maxLength={15}
                  helpText="2〜15文字"
                />

                <div className="space-y-3">
                  <p className={`text-sm font-bold uppercase tracking-wider font-mono ${themeLabelClass(themeVariant)}`}>
                    経歴
                  </p>
                  {BACKGROUNDS.map((bg) => (
                    <BackgroundCard
                      key={bg.id}
                      background={bg}
                      isSelected={selectedBackground?.id === bg.id}
                      onSelect={setSelectedBackground}
                    />
                  ))}
                </div>

                <div className="space-y-3">
                  <p className={`text-sm font-bold uppercase tracking-wider font-mono ${themeLabelClass(themeVariant)}`}>
                    ボーナス
                  </p>
                  <div className="flex justify-center">
                    <div className={`border px-4 py-2 text-center flex items-center gap-2 ${themeBorderBgClass(themeVariant)}`}>
                      <div className="text-xs opacity-60 pt-2">残り</div>
                      <div className={`text-2xl font-bold ${remainingPoints > 0 ? "text-[#ffb000]" : themeLabelClass(themeVariant)}`}>
                        {remainingPoints} pt
                      </div>
                    </div>
                  </div>
                  {STAT_KEYS.map((stat) => (
                    <StatAllocationRow
                      key={stat}
                      stat={stat}
                      bonus={bonusAllocation[stat]}
                      canDecrement={bonusAllocation[stat] > 0}
                      canIncrement={remainingPoints > 0}
                      onDecrement={() => handleBonusChange(stat, -1)}
                      onIncrement={() => handleBonusChange(stat, 1)}
                    />
                  ))}
                </div>

                <ErrorBanner message={error} />

                <div className="flex gap-3">
                  <SciFiButton
                    icon={<IconPlayerPlayFilled className="w-[1em] h-[1em]" />}
                    variant={themeVariant}
                    size="lg"
                    onClick={handlePhase4Next}
                    disabled={!pilotName.trim() || !selectedBackground || remainingPoints !== 0}
                    className="flex-1"
                  >
                    NEXT
                  </SciFiButton>
                </div>
              </div>
            )}

            {/* ─── Phase 5: 確認 ─── */}
            {phase === 5 && faction && selectedBackground && (
              <div className="space-y-6">
                <RegistrationSummary
                  pilotName={pilotName.trim()}
                  faction={faction}
                  background={selectedBackground}
                  bonus={bonusAllocation}
                />
                <div className="flex gap-3">
                  <SciFiButton
                    icon={<IconPlayerPlayFilled className="w-[1em] h-[1em] -scale-x-100" />}
                    variant="secondary"
                    size="lg"
                    onClick={() => { setPhase(4); setError(null); }}
                    className="flex-1"
                  >
                    BACK
                  </SciFiButton>
                  <SciFiButton
                    variant={themeVariant}
                    size="lg"
                    onClick={handlePhase5Submit}
                    className="flex-1"
                  >
                    入隊する
                  </SciFiButton>
                </div>
              </div>
            )}

            {/* ─── Phase 6: 入隊許可 ─── */}
            {phase === 6 && (
              <div className="space-y-6 text-center">
                {!enrollmentComplete ? (
                  <div className="space-y-4 py-8">
                    <IconSettings className="w-10 h-10 mx-auto animate-pulse" />
                    <p className={`text-sm ${themeTextClass(themeVariant)}`}>
                      入隊手続き処理中...
                    </p>
                    <ErrorBanner message={error} />
                    {error && (
                      <SciFiButton
                        variant={themeVariant}
                        size="md"
                        onClick={handlePhase5Submit}
                        disabled={isSubmitting}
                      >
                        再試行
                      </SciFiButton>
                    )}
                  </div>
                ) : (
                  <div className="space-y-6 py-4">
                    <IconMedal2 className="w-10 h-10 mx-auto mb-4 animate-bounce" />
                    <SciFiHeading
                      level={2}
                      variant={themeVariant}
                      className="border-l-0 pl-0 text-center"
                    >
                      入隊許可
                    </SciFiHeading>

                    <div
                      className={`border-2 p-6 mx-auto max-w-sm space-y-3 transition-all duration-700 ${
                        faction === "FEDERATION"
                          ? "border-[#00f0ff] bg-[#00f0ff]/5"
                          : "border-[#ffb000] bg-[#ffb000]/5"
                      }`}
                    >
                      <div className="text-xs opacity-60 uppercase tracking-widest">
                        {faction && FACTION_LABELS[faction]}
                      </div>
                      <div className="text-xl font-bold">{pilotName}</div>
                      <div className="border-t border-current/20 pt-2 mt-2">
                        <div className="text-xs opacity-60">
                          配備機体 {enrollmentUnitName}
                        </div>
                      </div>
                    </div>

                    <SciFiButton
                      icon={<IconPlayerPlayFilled className="w-[1em] h-[1em]" />}
                      variant={themeVariant}
                      size="lg"
                      onClick={() => router.push("/")}
                    >
                      ホームへ
                    </SciFiButton>
                  </div>
                )}
              </div>
            )}

            {/* ─── サインインリンク ─── */}
            {phase <= 2 && (
              <p className="text-center text-xs opacity-40">
                アカウントをお持ちの方は{" "}
                <Link href="/sign-in" className="underline hover:opacity-80">
                  ログイン
                </Link>
              </p>
            )}
          </div>
        </SciFiPanel>
      </div>
    </div>
  );
}
