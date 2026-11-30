export function Logo() {
  return (
    <a
      href="/dashboard"
      className="flex items-center gap-2"
      aria-label="LuBella AI Marketing Manager"
    >
      <div className="w-8 h-8 rounded-lg bg-brand-deep flex items-center justify-center text-white font-display font-bold text-sm">
        L
      </div>
      <span className="font-display font-bold text-brand-deep text-sm tracking-tight">LuBella Marketing</span>
    </a>
  );
}
