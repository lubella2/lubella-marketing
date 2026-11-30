import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-brand-soft px-4">
      <div className="card text-center">
        <h1 className="text-3xl font-display font-bold text-brand-deep mb-2">404</h1>
        <p className="text-slate-600 mb-6">Page not found.</p>
        <Link href="/dashboard" className="btn-primary">
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
