const VARIANT_CLASSES = {
  primary: { bar: "bg-[#00ff41]", text: "text-[#00ff41]/70" },
  secondary: { bar: "bg-[#ffb000]", text: "text-[#ffb000]/70" },
  accent: { bar: "bg-[#00f0ff]", text: "text-[#00f0ff]/70" },
};

interface StepIndicatorProps {
  /** 今の段階（1 から） */
  currentStep: number;
  /** 段階の名前。数が段階の数になる */
  labels: readonly string[];
  variant?: keyof typeof VARIANT_CLASSES;
}

/** 登録の進み具合と、今の段階の名前を示す。 */
export function StepIndicator({ currentStep, labels, variant = "primary" }: StepIndicatorProps) {
  const { bar, text } = VARIANT_CLASSES[variant];
  return (
    <div className="mt-4 font-mono">
      <div className="flex gap-1.5">
        {labels.map((label, i) => (
          <div
            key={label}
            className={`h-1 flex-1 transition-all duration-300 ${bar} ${i < currentStep ? "" : "opacity-20"}`}
          />
        ))}
      </div>
      <p className={`mt-2 text-sm ${text}`}>
        {currentStep} / {labels.length}　{labels[currentStep - 1]}
      </p>
    </div>
  );
}
