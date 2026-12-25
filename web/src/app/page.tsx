'use client';

import { useEffect, useState } from 'react';
import { FeatureShowcases } from '@/components/landing/FeatureShowcases';
import { LandingFooter } from '@/components/landing/LandingFooter';
import { LandingHero } from '@/components/landing/LandingHero';
import {
  parseLandingBenchmark,
  VERIFIED_FALLBACK_BENCHMARK,
} from '@/components/landing/benchmarkData';

export default function LandingPage() {
  const [exposedAmountCount, setExposedAmountCount] = useState(
    VERIFIED_FALLBACK_BENCHMARK.confidentialTxsWithPlaintextAmountLeak,
  );

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/benchmarks/latest-bsc-testnet.json', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.metadata?.mode === 'bsc-testnet') {
          setExposedAmountCount(parseLandingBenchmark(json).confidentialTxsWithPlaintextAmountLeak);
        }
      } catch {
        // Keep verified fallback value
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="w-full">
      <LandingHero />
      <FeatureShowcases exposedAmountCount={exposedAmountCount} />
      <LandingFooter />
    </div>
  );
}
