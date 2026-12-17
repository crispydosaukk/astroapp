import { NativeModules, Platform } from 'react-native';

const CallKeepAliveNative = NativeModules.CallKeepAlive as
  | {
      setCallActive?: (active: boolean) => Promise<boolean>;
      startOutgoingRingback?: () => Promise<boolean>;
      startIncomingRingtone?: () => Promise<boolean>;
      playCallConnectedCue?: () => Promise<boolean>;
      stopCallSounds?: () => Promise<boolean>;
    }
  | undefined;

/**
 * Keeps CPU/Wi-Fi/Screen awake and configures communication audio routing
 * during active live voice/video consultations on both Android and iOS
 * so WebRTC and per-minute billing timers stay alive reliably.
 *
 * Note: On iOS, native audio session keep-alive is configured in AppDelegate.swift
 * and WebView screen wakeLock is managed in webrtcCallHtml.ts so zero extra
 * native pods or npm dependencies are required.
 */
export async function setCallKeepAlive(active: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await CallKeepAliveNative?.setCallActive?.(active);
  } catch {
    // Non-fatal fallback if native module hasn't been linked
  }
}

export async function startOutgoingRingback(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await CallKeepAliveNative?.startOutgoingRingback?.();
  } catch {}
}

export async function startIncomingRingtone(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await CallKeepAliveNative?.startIncomingRingtone?.();
  } catch {}
}

export async function playCallConnectedCue(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await CallKeepAliveNative?.playCallConnectedCue?.();
  } catch {}
}

export async function stopCallSounds(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await CallKeepAliveNative?.stopCallSounds?.();
  } catch {}
}
