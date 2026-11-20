/** The look of an on/off switch. The button around it carries the role and the state. */
export function Switch({ on, compact }: { on: boolean; compact: boolean }) {
  const [w, h, knob] = compact ? [34, 18, 14] : [46, 28, 22];
  const pad = (h - knob) / 2;
  return (
    <span
      aria-hidden="true"
      className="relative flex-none rounded-full transition-colors"
      style={{ width: w, height: h, background: on ? "var(--color-accent)" : "#C9C9C2" }}
    >
      <span
        className="absolute rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] transition-[left]"
        style={{ top: pad, left: on ? w - knob - pad : pad, width: knob, height: knob }}
      />
    </span>
  );
}
