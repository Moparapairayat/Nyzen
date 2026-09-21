// The KYC SDK is native-only; on the web the screen shows its "not available" state.
import React from 'react';

export function DiditSdkView() {
  return null;
}

export const DiditSdk = { start: async () => ({ status: 'unavailable' }) };
export default { DiditSdkView, DiditSdk };
