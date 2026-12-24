'use client';

import { AppRecordingsBand } from './AppRecordingsBand';
import { AuditBand } from './AuditBand';
import { VaultTilesBand } from './VaultTilesBand';
import type { LandingBenchmarkSummary } from './benchmarkData';

export function FeatureShowcases({ data }: { data: LandingBenchmarkSummary }) {
  return (
    <>
      <AppRecordingsBand />
      <VaultTilesBand data={data} />
      <AuditBand data={data} />
    </>
  );
}
