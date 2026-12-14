import { Skeleton } from '@/components/States';

// Shown while the server fetches a report (e.g. switching periods or opening history).
export default function Loading() {
  return (
    <main className="content" aria-busy="true" aria-label="Loading report">
      <div className="loading-bar" aria-hidden="true" />
      <Skeleton />
    </main>
  );
}
