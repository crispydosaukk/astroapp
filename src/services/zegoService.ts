/**
 * ZegoCloud & WebRTC Call Integration Service for AstroParihar
 * 
 * Synchronized with website credentials and call routing:
 * - App ID: 1951519898
 * - Server Secret: d68c140051b7d8f2404c2b2b9b586886
 * - Web Call Room: https://astroparihar.com/call/[roomID]
 * - AI Voice Room: https://astroparihar.com/ai-call/[sessionId]
 */
import * as Linking from 'expo-linking';

export const ZEGO_CONFIG = {
  appId: 1951519898,
  serverSecret: 'd68c140051b7d8f2404c2b2b9b586886',
  webCallBaseUrl: 'https://astroparihar.com/call/',
  aiCallBaseUrl: 'https://astroparihar.com/ai-call/',
} as const;

/**
 * Generate unique room ID conforming to website format:
 * e.g. room_1730000000000_abc123
 */
export function generateZegoRoomId(prefix = 'room'): string {
  const ts = Date.now();
  const rand = Math.random().toString(36).substring(2, 9);
  return `${prefix}_${ts}_${rand}`;
}

/**
 * Generate unique AI consultation session ID:
 * e.g. ai_session_1730000000000_xyz456
 */
export function generateAiSessionId(): string {
  const ts = Date.now();
  const rand = Math.random().toString(36).substring(2, 9);
  return `ai_session_${ts}_${rand}`;
}

/**
 * Checks whether the current ZegoCloud AppID is missing or known-invalid (e.g. 1951519898).
 * When true, call screens launch our built-in peer-to-peer WebRTC room directly so Zego's
 * failing login cannot fire `onLeaveRoom` / `CALL_ENDED` and abort the consultation.
 */
let cachedPreferWebRtc: { val: boolean; ts: number } | null = null;
const KNOWN_INVALID_ZEGO_APP_IDS = new Set(['', '123456789', '1951519898']);

export async function shouldUseDirectWebRtc(): Promise<boolean> {
  const now = Date.now();
  if (cachedPreferWebRtc && now - cachedPreferWebRtc.ts < 30_000) {
    return cachedPreferWebRtc.val;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      'https://firestore.googleapis.com/v1/projects/astroparihar-85e2d/databases/(default)/documents/settings/general?key=AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g',
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const rawAppId = String(data?.fields?.zegoAppId?.stringValue || '').trim();
      const rawSecret = String(data?.fields?.zegoServerSecret?.stringValue || '').trim();
      const invalid =
        !rawAppId ||
        !rawSecret ||
        rawSecret === 'PLACEHOLDER_SECRET' ||
        KNOWN_INVALID_ZEGO_APP_IDS.has(rawAppId);
      cachedPreferWebRtc = { val: invalid, ts: now };
      return invalid;
    }
  } catch {
    // Offline / timeout fallback -> prefer direct WebRTC instead of hanging on Zego
  }
  return true;
}

/**
 * Live call room identifier resolver - strictly in-app navigation only
 */
export async function openZegoCallRoom(roomId: string): Promise<boolean> {
  // Never redirect to external website; all consultations run 100% natively in-app
  return true;
}

/**
 * AI Astrologer voice consultation session resolver - strictly in-app navigation only
 */
export async function openAiCallRoom(sessionId: string): Promise<boolean> {
  // Never redirect to external website; all consultations run 100% natively in-app
  return true;
}
