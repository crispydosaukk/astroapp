import { NativeModules, Platform } from 'react-native';

const CallKeepAliveNative = NativeModules.CallKeepAlive as
  | { setCallActive?: (active: boolean) => Promise<boolean> }
  | undefined;

/**
 * Keeps Android CPU/Wi-Fi/Screen awake and configures communication audio routing
 * during active live voice/video consultations so WebRTC never disconnects after 2-3 minutes.
 */
export async function setCallKeepAlive(active: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await CallKeepAliveNative?.setCallActive?.(active);
  } catch {
    // Non-fatal fallback if native binary hasn't been rebuilt yet
  }
}
