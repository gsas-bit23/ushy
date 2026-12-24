'use client';

import { useEffect, useState } from 'react';
import { FeatureShowcases } from '@/components/landing/FeatureShowcases';
import { LandingFooter } from '@/components/landing/LandingFooter';
import { LandingHero } from '@/components/landing/LandingHero';
import { ProofStrip } from '@/components/landing/ProofStrip';
import {
  parseLandingBenchmark,
  VERIFIED_FALLBACK_BENCHMARK,
  type LandingBenchmarkSummary,
} from '@/components/landing/benchmarkData';

export default function LandingPage() {
  const [benchmark, setBenchmark] = useState<LandingBenchmarkSummary>(VERIFIED_FALLBACK_BENCHMARK);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/benchmarks/latest-bsc-testnet.json', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.metadata?.mode === 'bsc-testnet') {
          setBenchmark(parseLandingBenchmark(json));
        }
      } catch {
        // Keep exact verified fallback values from the live chain 97 benchmark
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="w-full">
      <LandingHero data={benchmark} />
      <ProofStrip data={benchmark} />
      <FeatureShowcases data={benchmark} />
      <LandingFooter />
    </div>
  );
}
