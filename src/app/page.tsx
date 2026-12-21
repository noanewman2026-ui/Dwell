'use client';

import React, { useEffect } from 'react';

export default function HomePage() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#F8F9FA] dark:bg-[#111214] shadow-none sm:shadow-xl sm:border-x sm:border-[#E5E7EB] dark:sm:border-[#23262D]">
      <iframe
        src="/preview.html"
        title="Dwell — Calm Shared Living"
        className="w-full h-screen border-0 block"
      />
    </div>
  );
}
