import { useState, useEffect, useCallback } from 'react';
import browser from 'webextension-polyfill';
import type { BridgeStatus } from '@/types';

/**
 * Checks whether FoxStream Bridge is installed on mount.
 * Does not poll — only checks on mount and explicit recheck().
 */
export function useBridgeStatus(): {
  status: BridgeStatus;
  recheck: () => void;
} {
  const [status, setStatus] = useState<BridgeStatus>('unchecked');

  const check = useCallback(() => {
    setStatus('unchecked');
    browser.runtime
      .sendMessage({ type: 'CHECK_BRIDGE' })
      .then((response: unknown) => {
        const r = response as { type: string; status: BridgeStatus } | undefined;
        if (r?.type === 'BRIDGE_STATUS') {
          setStatus(r.status);
        } else {
          setStatus('not_installed');
        }
      })
      .catch(() => setStatus('not_installed'));
  }, []);

  useEffect(() => { check(); }, [check]);

  return { status, recheck: check };
}
