import browser from 'webextension-polyfill';
import type { BridgeStatus } from '@/types';

const BRIDGE_APP_ID = 'foxstream_bridge';

type BridgeMessage = Record<string, unknown>;
type MessageHandler = (msg: BridgeMessage) => void;

let port: browser.Runtime.Port | null = null;
let messageHandler: MessageHandler | null = null;

/**
 * Returns the current native messaging port, connecting if needed.
 * Registers onMessage/onDisconnect handlers on first connect.
 */
function getPort(): browser.Runtime.Port {
  if (port) return port;

  port = browser.runtime.connectNative(BRIDGE_APP_ID);

  port.onMessage.addListener((msg: unknown) => {
    if (messageHandler && msg && typeof msg === 'object') {
      messageHandler(msg as BridgeMessage);
    }
  });

  port.onDisconnect.addListener(() => {
    port = null;
  });

  return port;
}

/**
 * Sets the handler called for every message received from the bridge.
 */
export function onBridgeMessage(handler: MessageHandler): void {
  messageHandler = handler;
}

/**
 * Sends a JSON message to the bridge via native messaging.
 */
export function sendToBridge(msg: Record<string, unknown>): void {
  getPort().postMessage(msg);
}

/**
 * Checks whether the bridge is installed and responds to ping.
 */
export async function checkBridgeInstalled(): Promise<BridgeStatus> {
  try {
    const response = await browser.runtime.sendNativeMessage(
      BRIDGE_APP_ID,
      { action: 'ping' }
    );
    const msg = response as Record<string, unknown>;
    return msg?.type === 'pong' ? 'connected' : 'not_installed';
  } catch {
    return 'not_installed';
  }
}
