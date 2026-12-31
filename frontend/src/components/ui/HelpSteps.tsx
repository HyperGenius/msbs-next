interface HelpStepsProps {
  steps: { label: string; desc: string }[];
}

/** ヘルプに出す、番号付きの手順。 */
export default function HelpSteps({ steps }: HelpStepsProps) {
  return (
    <ol>
      {steps.map(({ label, desc }, i) => (
        <li key={label} className="flex gap-4 py-3 border-t border-[#00f0ff]/20">
          <span className="text-lg leading-tight font-bold text-[#00f0ff]">{i + 1}</span>
          <div>
            <p className="font-bold text-[#00f0ff]">{label}</p>
            <p>{desc}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
