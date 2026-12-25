'use client';

import { AppRecordingsBand } from './AppRecordingsBand';
import { AuditBand } from './AuditBand';
import { VaultTilesBand } from './VaultTilesBand';

export function FeatureShowcases({ exposedAmountCount }: { exposedAmountCount: number }) {
  return (
    <>
      <AppRecordingsBand />
      <VaultTilesBand />
      <AuditBand exposedAmountCount={exposedAmountCount} />
    </>
  );
}
