import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Suspense } from 'react';
import NavProgress from '@/components/NavProgress';

// Inter is downloaded at build time and served from this app (no request to Google at runtime).
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

export const metadata: Metadata = {
  title: { default: 'Keel · Koya Talent', template: '%s · Keel' },
  description: 'Keel: operations reporting for Koya Talent. Sales, Project Delivery and People Ops KPIs with AI analysis.',
  applicationName: 'Keel',
};
export const viewport: Viewport = { themeColor: '#f6f6f3', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={inter.variable}><body><Suspense fallback={null}><NavProgress /></Suspense>{children}</body></html>;
}
