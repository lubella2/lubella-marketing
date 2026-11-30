export function Footer() {
  return (
    <footer className="mt-12 pt-6 border-t border-brand-line">
      <div className="max-w-6xl mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-3">
        <p className="text-xs text-slate-500">
          LuBella AI Marketing Manager — read-only connector to the LuBella
          management app. No operational data is modified.
        </p>
        <p className="text-xs text-slate-500">
          Built on Next.js + Supabase. Free tier only.
        </p>
      </div>
    </footer>
  );
}
