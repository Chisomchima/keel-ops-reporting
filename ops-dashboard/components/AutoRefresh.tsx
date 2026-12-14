'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// While a run is "running", re-render the server page every 3s (max 6 minutes).
export default function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > 6 * 60_000) return clearInterval(t);
      router.refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
