import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { Suspense } from 'react';
import NavProgress from '@/components/NavProgress';

// Plus Jakarta Sans (same as the Koya clinic app) is downloaded at build time and served from this app (no request to Google at runtime).
const sans = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

export const metadata: Metadata = {
  title: { default: 'Keel · Koya Talent', template: '%s · Keel' },
  description: 'Keel: operations reporting for Koya Talent. Sales, Project Delivery and People Ops KPIs with AI analysis.',
  applicationName: 'Keel',
};
export const viewport: Viewport = { themeColor: '#f8fafd', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={sans.variable}><body><Suspense fallback={null}><NavProgress /></Suspense>{children}</body></html>;
}
