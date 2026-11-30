import type { Metadata } from 'next';
import './globals.css';
import { ClientWrapper } from '@/components/client-wrapper';

export const metadata: Metadata = {
  title: 'LuBella AI Marketing Manager',
  description: 'AI-powered marketing management for LuBella Cosmetics & Accessories',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased bg-brand-soft text-slate-900">
        <ClientWrapper>{children}</ClientWrapper>
      </body>
    </html>
  );
}
