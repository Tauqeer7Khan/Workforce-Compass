export default function ModelTag({
  label = "Model estimate",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border border-brand-line bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-strong ${className}`}
    >
      {label}
    </span>
  );
}
