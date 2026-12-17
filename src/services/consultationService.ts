/**
 * Real-time Astrologer Consultation & WebRTC Billing Bridge
 * AstroParihar - Mobile & Web Parity Service
 *
 * Connects directly to Firebase Firestore ('consultations' collection)
 * and AstroParihar Live Billing Endpoints (/api/start-call-billing, /api/deduct-minute)
 */

import { API_ENDPOINTS, LIVE_BASE_URL } from '@/config/api';
import { generateZegoRoomId } from './zegoService';

const FIREBASE_PROJECT_ID = 'astroparihar-85e2d';
const FIREBASE_API_KEY = 'AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

export interface ConsultationBookingParams {
  astrologerId: string;
  astrologerName: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerDob?: string;
  customerTob?: string;
  customerPob?: string;
  customerGender?: string;
  customerRelation?: string;
  type: 'voice' | 'video' | 'chat';
  price: number;
  roomID?: string;
  duration?: number;
}

export interface ConsultationStatusResult {
  success: boolean;
  consultationId?: string;
  status: 'pending' | 'active' | 'cancelled' | 'declined' | 'completed' | 'unknown';
  roomID?: string;
  astrologerName?: string;
  price?: number;
  duration?: number;
  acceptedAt?: string;
  endedBy?: string;
  error?: string;
}

/**
 * 1. Create a live consultation booking in Firestore
 * This triggers the incoming call popup & ringtone on the Astrologer's web dashboard!
 */
export async function createConsultationBooking(
  params: ConsultationBookingParams
): Promise<{ success: boolean; consultationId?: string; roomID: string; error?: string }> {
  const roomID = params.roomID || generateZegoRoomId();
  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const timeStr = now.toLocaleTimeString('en-US', { hour12: false }).slice(0, 5);

  const safeRatePerMin = Math.max(1, Math.round(Number(params.price) || 25));
  const safeDurationMins = Math.max(1, Math.round(Number(params.duration) || 5));
  const estimatedTotalAmount = Math.round(safeRatePerMin * safeDurationMins);

  const payload = {
    fields: {
      astrologerId: { stringValue: params.astrologerId },
      astrologerName: { stringValue: params.astrologerName },
      customerId: { stringValue: params.customerId },
      customerName: { stringValue: params.customerName || 'Customer' },
      customerPhone: { stringValue: params.customerPhone || '' },
      customerDob: { stringValue: params.customerDob || '' },
      customerTob: { stringValue: params.customerTob || '' },
      customerPob: { stringValue: params.customerPob || '' },
      customerGender: { stringValue: params.customerGender || '' },
      customerRelation: { stringValue: params.customerRelation || 'Myself' },
      roomID: { stringValue: roomID },
      type: { stringValue: params.type === 'video' ? 'video' : 'call' },
      price: { integerValue: String(safeRatePerMin) },
      ratePerMin: { integerValue: String(safeRatePerMin) },
      totalAmount: { integerValue: String(estimatedTotalAmount) },
      duration: { integerValue: String(safeDurationMins) },
      status: { stringValue: 'pending' },
      date: { stringValue: dateStr },
      time: { stringValue: timeStr },
      createdAt: { timestampValue: now.toISOString() },
      source: { stringValue: 'mobile_app' },
    },
  };

  try {
    const res = await fetch(`${FIRESTORE_BASE_URL}/consultations?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const data = await res.json();
      const docName = data.name || '';
      const consultationId = docName.split('/').pop();

      // Immediately wake/notify the astrologer's device via high-priority push notification
      fetch(API_ENDPOINTS.notifyAstrologer, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          astrologerId: params.astrologerId,
          astrologerName: params.astrologerName,
          customerName: params.customerName || 'Customer',
          consultationId,
          roomID,
          type: params.type === 'video' ? 'video' : 'call',
          price: safeRatePerMin,
          duration: safeDurationMins,
          totalAmount: estimatedTotalAmount,
        }),
      }).catch(() => {});

      return {
        success: true,
        consultationId,
        roomID,
      };
    } else {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        roomID,
        error: errData.error?.message || 'Failed to create consultation booking',
      };
    }
  } catch (err: any) {
    console.error('Error creating consultation booking:', err);
    return {
      success: false,
      roomID,
      error: err.message || 'Network error booking consultation',
    };
  }
}

/**
 * 2. Poll the status of a consultation
 * Returns 'pending', 'active' (astrologer accepted), 'declined', 'cancelled', or 'completed'
 */
export async function getConsultationStatus(
  consultationId: string
): Promise<ConsultationStatusResult> {
  if (!consultationId) {
    return { success: false, status: 'unknown', error: 'Missing consultation ID' };
  }

  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/consultations/${encodeURIComponent(consultationId)}?key=${FIREBASE_API_KEY}`
    );

    if (res.ok) {
      const data = await res.json();
      const fields = data.fields || {};
      const status = fields.status?.stringValue || 'pending';
      const roomID = fields.roomID?.stringValue;
      const astrologerName = fields.astrologerName?.stringValue;
      const price = fields.price?.integerValue
        ? Number(fields.price.integerValue)
        : fields.price?.doubleValue !== undefined
        ? Number(fields.price.doubleValue)
        : undefined;
      const duration = fields.duration?.integerValue
        ? Number(fields.duration.integerValue)
        : fields.duration?.doubleValue !== undefined
        ? Number(fields.duration.doubleValue)
        : undefined;
      const acceptedAt = fields.acceptedAt?.stringValue;
      const endedBy = fields.endedBy?.stringValue;

      return {
        success: true,
        consultationId,
        status: status as any,
        roomID,
        astrologerName,
        price,
        duration,
        acceptedAt,
        endedBy,
      };
    } else {
      return { success: false, status: 'unknown', error: 'Consultation document not found' };
    }
  } catch (err: any) {
    return { success: false, status: 'unknown', error: err.message || 'Error checking status' };
  }
}

/**
 * Check Firestore WebRTC signaling room status (`webrtc_rooms/{roomID}`) directly
 * so peer hangups propagate rapidly on both iOS and Android even if WKWebView pauses JS.
 */
export async function getCallRoomStatus(
  roomID?: string | null
): Promise<{ status: string; endedBy?: string }> {
  if (!roomID) return { status: 'unknown' };
  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/webrtc_rooms/${encodeURIComponent(roomID)}?key=${FIREBASE_API_KEY}`
    );
    if (!res.ok) return { status: 'unknown' };
    const data = await res.json();
    const f = data.fields || {};
    return {
      status: String(f.status?.stringValue || 'unknown').toLowerCase(),
      endedBy: f.endedBy?.stringValue ? String(f.endedBy.stringValue).toLowerCase() : undefined,
    };
  } catch {
    return { status: 'unknown' };
  }
}

/**
 * Signal the peer WebRTC signaling room immediately that the call has ended.
 */
export async function signalCallRoomEnded(
  roomID?: string | null,
  endedBy: 'customer' | 'astrologer' | 'system' = 'system'
): Promise<void> {
  if (!roomID) return;
  try {
    await fetch(
      `${FIRESTORE_BASE_URL}/webrtc_rooms/${encodeURIComponent(
        roomID
      )}?updateMask.fieldPaths=status&updateMask.fieldPaths=endedBy&updateMask.fieldPaths=endedAt&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'ended' },
            endedBy: { stringValue: endedBy },
            endedAt: { stringValue: new Date().toISOString() },
          },
        }),
      }
    );
  } catch {}
}

/**
 * 3. Cancel consultation if astrologer did not respond in time or user backs out
 */
export async function cancelConsultationBooking(
  consultationId: string,
  reason: string = 'User cancelled',
  roomID?: string
): Promise<boolean> {
  if (!consultationId) return false;
  if (roomID) {
    signalCallRoomEnded(roomID, 'customer').catch(() => {});
  }

  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/consultations/${encodeURIComponent(consultationId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=cancelledReason&updateMask.fieldPaths=endedBy&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'cancelled' },
            cancelledReason: { stringValue: reason },
            endedBy: { stringValue: 'customer' },
          },
        }),
      }
    );
    return res.ok;
  } catch (err) {
    console.warn('Error cancelling consultation:', err);
    return false;
  }
}

/**
 * 4. Mark consultation as completed upon call termination
 */
export async function completeConsultationBooking(
  consultationId: string,
  opts?: {
    endedBy?: 'customer' | 'astrologer' | 'system';
    roomID?: string;
    durationMinutes?: number;
    billedMinutes?: number;
    totalBilledAmount?: number;
  }
): Promise<boolean> {
  if (!consultationId) return false;
  const completedAt = new Date().toISOString();
  const endedBy = opts?.endedBy;

  if (opts?.roomID && endedBy) {
    signalCallRoomEnded(opts.roomID, endedBy).catch(() => {});
  }

  const hasDuration = typeof opts?.durationMinutes === 'number' && opts.durationMinutes > 0;
  const hasBilledMins = typeof opts?.billedMinutes === 'number' && opts.billedMinutes > 0;
  const hasTotalBilled = typeof opts?.totalBilledAmount === 'number' && opts.totalBilledAmount >= 0;

  const maskParts = [
    'status',
    'completedAt',
    ...(endedBy ? ['endedBy'] : []),
    ...(hasDuration ? ['durationMinutes'] : []),
    ...(hasBilledMins ? ['billedMinutes'] : []),
    ...(hasTotalBilled ? ['totalBilledAmount', 'totalAmount', 'amount'] : []),
  ]
    .map((p) => `updateMask.fieldPaths=${p}`)
    .join('&');

  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/consultations/${encodeURIComponent(consultationId)}?${maskParts}&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'completed' },
            completedAt: { stringValue: completedAt },
            ...(endedBy ? { endedBy: { stringValue: endedBy } } : {}),
            ...(hasDuration ? { durationMinutes: { integerValue: String(Math.round(opts!.durationMinutes!)) } } : {}),
            ...(hasBilledMins ? { billedMinutes: { integerValue: String(Math.round(opts!.billedMinutes!)) } } : {}),
            ...(hasTotalBilled
              ? {
                  totalBilledAmount: { doubleValue: opts!.totalBilledAmount! },
                  totalAmount: { doubleValue: opts!.totalBilledAmount! },
                  amount: { doubleValue: opts!.totalBilledAmount! },
                }
              : {}),
          },
        }),
      }
    );
    return res.ok;
  } catch (err) {
    console.warn('Error completing consultation:', err);
    return false;
  }
}

/**
 * 5. Start live server call billing
 * Matches website /api/start-call-billing
 * Deducts 1st minute from user's Firestore wallet and records wallet_transactions entry
 */
export async function startCallBilling(
  consultationId: string
): Promise<{ success: boolean; error?: string }> {
  if (!consultationId) return { success: false, error: 'Missing consultationId' };

  try {
    const res = await fetch(`${LIVE_BASE_URL}/api/start-call-billing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consultationId }),
    });

    if (res.ok) {
      const data = await res.json();
      return { success: Boolean(data.success) };
    } else {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Failed to start billing' };
    }
  } catch (err: any) {
    console.warn('startCallBilling error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 6. Deduct per-minute consultation fee
 * Matches website /api/deduct-minute
 * Deducts 1 minute every 60s from user's Firestore wallet
 * Returns HTTP 402 if balance is depleted
 */
export async function deductMinuteBilling(
  consultationId: string,
  minutes: number = 1
): Promise<{ success: boolean; remainingBalance?: number; error?: string; isDepleted?: boolean }> {
  if (!consultationId) return { success: false, error: 'Missing consultationId' };
  const safeMinutes = Math.max(1, Math.min(60, Math.round(Number(minutes) || 1)));

  try {
    const res = await fetch(`${LIVE_BASE_URL}/api/deduct-minute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consultationId, minutes: safeMinutes }),
    });

    if (res.ok) {
      const data = await res.json();
      return {
        success: true,
        remainingBalance: data.remainingBalance,
      };
    } else if (res.status === 402) {
      return {
        success: false,
        isDepleted: true,
        error: 'Insufficient wallet balance for next minute',
      };
    } else {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Failed to deduct minute' };
    }
  } catch (err: any) {
    console.warn('deductMinuteBilling error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 7. Deduct from wallet for one-off services (AI chat prompts, reports, parihars)
 * Matches website /api/deduct-service-wallet
 */
export async function deductServiceWallet(params: {
  userId: string;
  userEmail?: string;
  amount: number;
  serviceId?: string;
  serviceTitle: string;
  serviceType?: string;
  details?: any;
}): Promise<{ success: boolean; newBalance?: number; reportContent?: string; error?: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${LIVE_BASE_URL}/api/deduct-service-wallet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      return {
        success: true,
        newBalance: data.newBalance,
        reportContent: data.reportContent,
      };
    } else {
      const errData = await res.json().catch(() => ({}));
      return { success: false, error: errData.error || 'Deduction failed' };
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/* ============================================================================
 * ASTROLOGER PORTAL LIVE FIRESTORE & CONSULTATION CONNECTIVITY HELPERS
 * Mirrors website:
 * - /astrologer-dashboard
 * - /astrologer-dashboard/consultations
 * - /astrologer-dashboard/earnings
 * - /astrologer-dashboard/profile
 * - /call/[roomID]
 * ============================================================================ */

function parseFirestoreVal(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(parseFirestoreVal);
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    Object.keys(fields).forEach((k) => {
      out[k] = parseFirestoreVal(fields[k]);
    });
    return out;
  }
  return val;
}

function parseFirestoreDoc(docObj: any): Record<string, any> {
  const fields = docObj?.fields || {};
  const result: Record<string, any> = {};
  Object.keys(fields).forEach((k) => {
    result[k] = parseFirestoreVal(fields[k]);
  });
  if (docObj?.name) {
    result.id = docObj.name.split('/').pop();
  }
  return result;
}

function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    Object.keys(val).forEach((k) => {
      fields[k] = toFirestoreValue(val[k]);
    });
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function isGenericAstroName(val: any): boolean {
  const s = String(val || '').trim().toLowerCase();
  return !s || ['verified astrologer', 'astrologer', 'astrologer candidate', 'unknown astrologer', 'acharya'].includes(s);
}

/**
 * 8. Fetch Astrologer Profile from Firestore (`astrologers/{id}` or `candidates/{id}`)
 */
export async function fetchAstrologerProfileFromFirestore(
  astrologerId: string
): Promise<Record<string, any> | null> {
  if (!astrologerId) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const fetchOpts: RequestInit = {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    };
    const [res1, res2] = await Promise.all([
      fetch(`${FIRESTORE_BASE_URL}/astrologers/${encodeURIComponent(astrologerId)}?key=${FIREBASE_API_KEY}`, fetchOpts),
      fetch(`${FIRESTORE_BASE_URL}/candidates/${encodeURIComponent(astrologerId)}?key=${FIREBASE_API_KEY}`, fetchOpts),
    ]);

    const astDoc = res1.ok ? parseFirestoreDoc(await res1.json()) : null;
    const candDoc = res2.ok ? parseFirestoreDoc(await res2.json()) : null;

    if (astDoc && candDoc) {
      const merged = { ...candDoc, ...astDoc };
      if (isGenericAstroName(astDoc.name)) {
        const candRealName = [candDoc.name, candDoc.fullName, candDoc.applicationData?.name].find(
          (n) => !isGenericAstroName(n)
        );
        if (candRealName) merged.name = String(candRealName).trim();
      }
      return merged;
    }
    if (astDoc) return astDoc;
    if (candDoc) return candDoc;
  } catch (err) {
    console.warn('fetchAstrologerProfileFromFirestore error:', err);
  } finally {
    clearTimeout(timer);
  }
  return null;
}

/**
 * 9. Patch Astrologer fields in Firestore (`astrologers/{id}` & `candidates/{id}`)
 */
export async function saveAstrologerProfileToFirestore(
  astrologerId: string,
  updates: Record<string, any>
): Promise<boolean> {
  if (!astrologerId) return false;
  const keys = Object.keys(updates);
  if (keys.length === 0) return true;

  const maskQuery = keys
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');
  const fields: Record<string, any> = {};
  keys.forEach((k) => {
    fields[k] = toFirestoreValue(updates[k]);
  });

  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/astrologers/${encodeURIComponent(astrologerId)}?${maskQuery}&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      }
    );

    // Best-effort sync of name / nameUpdatedAt to candidates/{id} when present
    if (res.ok && (updates.name || updates.nameUpdatedAt)) {
      const candPatch: Record<string, any> = {};
      if (updates.name && !isGenericAstroName(updates.name)) candPatch.name = updates.name;
      if (updates.nameUpdatedAt) candPatch.nameUpdatedAt = updates.nameUpdatedAt;
      const candKeys = Object.keys(candPatch);
      if (candKeys.length > 0) {
        const candMask = candKeys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
        const candFields: Record<string, any> = {};
        candKeys.forEach((k) => {
          candFields[k] = toFirestoreValue(candPatch[k]);
        });
        fetch(
          `${FIRESTORE_BASE_URL}/candidates/${encodeURIComponent(astrologerId)}?${candMask}&key=${FIREBASE_API_KEY}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: candFields }),
          }
        ).catch(() => {});
      }
    }

    return res.ok;
  } catch (err) {
    console.warn('saveAstrologerProfileToFirestore error:', err);
    return false;
  }
}

/**
 * 10. Query all consultations for an Astrologer from Firestore (`consultations` collection)
 */
export async function fetchAstrologerConsultations(
  astrologerId: string
): Promise<Array<Record<string, any>>> {
  if (!astrologerId) return [];
  try {
    const queryBody = {
      structuredQuery: {
        from: [{ collectionId: 'consultations' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'astrologerId' },
            op: 'EQUAL',
            value: { stringValue: astrologerId },
          },
        },
        limit: 500,
      },
    };

    const res = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(queryBody),
    });

    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    const docs = rows
      .filter((r) => r.document)
      .map((r) => parseFirestoreDoc(r.document));

    docs.sort((a, b) => {
      const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tB - tA;
    });

    return docs;
  } catch (err) {
    console.warn('fetchAstrologerConsultations error:', err);
    return [];
  }
}

/**
 * 11. Accept an incoming customer consultation request
 * Calls `/api/accept-call` and updates Firestore `consultations/{id}` status to `'active'`
 */
export async function acceptConsultationCall(
  consultationId: string
): Promise<{ success: boolean; error?: string }> {
  if (!consultationId) return { success: false, error: 'Missing consultation ID' };
  const acceptedAt = new Date().toISOString();

  try {
    // Update Firestore directly so customer's mobile/web client detects 'active' immediately
    const patchRes = await fetch(
      `${FIRESTORE_BASE_URL}/consultations/${encodeURIComponent(consultationId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=acceptedAt&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'active' },
            acceptedAt: { stringValue: acceptedAt },
          },
        }),
      }
    );

    // Also notify backend /api/accept-call
    fetch(`${LIVE_BASE_URL}/api/accept-call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consultationId }),
    }).catch(() => {});

    if (patchRes.ok) {
      return { success: true };
    }
    return { success: false, error: 'Could not update consultation status' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Network error accepting call' };
  }
}

/**
 * 12. Decline an incoming customer consultation request
 */
export async function declineConsultationCall(
  consultationId: string,
  roomID?: string
): Promise<boolean> {
  if (!consultationId) return false;
  if (roomID) {
    signalCallRoomEnded(roomID, 'astrologer').catch(() => {});
  }
  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/consultations/${encodeURIComponent(consultationId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=endedBy&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'declined' },
            endedBy: { stringValue: 'astrologer' },
          },
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 13. Fetch Customer Profile (`users/{customerId}`) & Generated Reports (`service_requests`)
 * Used by Astrologers during an active consultation call (matches `/call/[roomID]` on website)
 */
export async function fetchCustomerProfileAndReports(customerId: string): Promise<{
  customerDetails: Record<string, any> | null;
  customerReports: Array<Record<string, any>>;
}> {
  if (!customerId) return { customerDetails: null, customerReports: [] };

  let customerDetails: Record<string, any> | null = null;
  let customerReports: Array<Record<string, any>> = [];

  try {
    const userRes = await fetch(
      `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(customerId)}?key=${FIREBASE_API_KEY}`
    );
    if (userRes.ok) {
      const userDoc = await userRes.json();
      customerDetails = parseFirestoreDoc(userDoc);
    }
  } catch {}

  // Fallback to active saved birth profile if root user doc lacks birth details
  const hasRootBirth = Boolean(
    customerDetails?.dob &&
      (customerDetails?.tob || customerDetails?.birthTime || customerDetails?.time) &&
      (customerDetails?.pob || customerDetails?.birthPlace || customerDetails?.place)
  );
  if (!hasRootBirth) {
    try {
      const bpRes = await fetch(
        `${LIVE_BASE_URL}/api/birth-profiles?userId=${encodeURIComponent(customerId)}`
      );
      if (bpRes.ok) {
        const bpData = await bpRes.json().catch(() => null);
        const list = Array.isArray(bpData?.profiles) ? bpData.profiles : [];
        const activeBp = list.find((p: any) => p?.active && p?.dob) || list.find((p: any) => p?.dob);
        if (activeBp) {
          customerDetails = {
            ...(customerDetails || { id: customerId }),
            name: customerDetails?.name || activeBp.name || 'Customer',
            dob: customerDetails?.dob || activeBp.dob || '',
            tob: customerDetails?.tob || customerDetails?.birthTime || activeBp.time || activeBp.tob || '',
            pob: customerDetails?.pob || customerDetails?.birthPlace || activeBp.place || activeBp.pob || '',
            gender: customerDetails?.gender || activeBp.gender || '',
          };
        }
      }
    } catch {}
  }

  try {
    const queryBody = {
      structuredQuery: {
        from: [{ collectionId: 'service_requests' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'userId' },
            op: 'EQUAL',
            value: { stringValue: customerId },
          },
        },
        limit: 30,
      },
    };
    const repRes = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(queryBody),
    });
    if (repRes.ok) {
      const rows = await repRes.json();
      if (Array.isArray(rows)) {
        customerReports = rows
          .filter((r) => r.document)
          .map((r) => parseFirestoreDoc(r.document))
          .filter((r) => !r.status || r.status === 'completed' || r.status === 'ready');
      }
    }
  } catch {}

  return { customerDetails, customerReports };
}

/**
 * 13. Query all consultations for a customer from Firestore (`consultations` & `ai_consultations`)
 * Matches both `customerId` (Firebase Auth UID) and phone variants (`phone_XXXXXXXXXX`, `+XXXXXXXXXX`).
 * Returns merged and sorted list with full astrologer, pricing, duration, and status details.
 */
export async function fetchCustomerConsultations(
  customerId?: string | null,
  phone?: string | null
): Promise<Array<Record<string, any>>> {
  const idsToTry = new Set<string>();
  if (customerId) idsToTry.add(customerId);
  if (phone) {
    const clean = phone.replace(/\D/g, '');
    if (clean) {
      idsToTry.add(clean);
      idsToTry.add(`+${clean}`);
      idsToTry.add(`phone_${clean}`);
    }
  }

  if (idsToTry.size === 0) return [];

  const results: Array<Record<string, any>> = [];
  const seenIds = new Set<string>();

  // 1. Query human astrologer consultations
  for (const id of idsToTry) {
    try {
      const queryBody = {
        structuredQuery: {
          from: [{ collectionId: 'consultations' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'customerId' },
              op: 'EQUAL',
              value: { stringValue: id },
            },
          },
          limit: 50,
        },
      };

      const res = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(queryBody),
      });

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (r.document) {
              const doc = parseFirestoreDoc(r.document);
              const docId = r.document.name?.split('/').pop() || doc.id || Math.random().toString();
              if (!seenIds.has(docId)) {
                seenIds.add(docId);
                results.push({ ...doc, id: docId, source: 'human' });
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('fetchCustomerConsultations human error for ID:', id, err);
    }
  }

  // 2. Query AI Astrologer consultations
  for (const id of idsToTry) {
    try {
      const queryBody = {
        structuredQuery: {
          from: [{ collectionId: 'ai_consultations' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'customerId' },
              op: 'EQUAL',
              value: { stringValue: id },
            },
          },
          limit: 50,
        },
      };

      const res = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(queryBody),
      });

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (r.document) {
              const doc = parseFirestoreDoc(r.document);
              const docId = r.document.name?.split('/').pop() || doc.id || Math.random().toString();
              if (!seenIds.has(docId)) {
                seenIds.add(docId);
                results.push({
                  ...doc,
                  id: docId,
                  source: 'ai',
                  astrologerName: doc.astrologerName || 'Acharya Devavrat (AI)',
                  type: doc.type || 'ai_chat',
                });
              }
            }
          }
        }
      }
    } catch {}
  }

  // 3. Sort descending by creation date (newest first)
  results.sort((a, b) => {
    const parseTime = (item: any) => {
      const raw = item.createdAt || item.startTime || item.date || item.timestamp;
      if (!raw) return 0;
      const t = new Date(raw).getTime();
      return isNaN(t) ? 0 : t;
    };
    return parseTime(b) - parseTime(a);
  });

  return results;
}

/**
 * 14. Fetch real customer reviews for an astrologer from Firestore (`astrologer_reviews` / `reviews`)
 */
export async function fetchAstrologerReviews(astrologerId: string): Promise<{
  reviews: Array<{ id: string; userName: string; comment: string; rating: number; createdAt: string }>;
  averageRating: number;
  reviewsCount: number;
}> {
  if (!astrologerId) return { reviews: [], averageRating: 0, reviewsCount: 0 };
  const collected: Array<{ id: string; userName: string; comment: string; rating: number; createdAt: string }> = [];
  const seen = new Set<string>();

  for (const collectionId of ['astrologer_reviews', 'reviews']) {
    try {
      const queryBody = {
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'astrologerId' },
              op: 'EQUAL',
              value: { stringValue: astrologerId },
            },
          },
          limit: 30,
        },
      };
      const res = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(queryBody),
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (!r.document) continue;
            const d = parseFirestoreDoc(r.document);
            const id = String(d.id || r.document.name?.split('/').pop() || Math.random());
            if (seen.has(id)) continue;
            seen.add(id);
            const comment = String(d.comment || d.review || d.feedback || d.message || '').trim();
            const ratingVal = Number(d.rating || d.stars || 5);
            if (comment || ratingVal > 0) {
              collected.push({
                id,
                userName: String(d.userName || d.customerName || d.author || 'Seeker'),
                comment,
                rating: Math.max(1, Math.min(5, ratingVal)),
                createdAt: String(d.createdAt || d.updatedAt || ''),
              });
            }
          }
        }
      }
    } catch {}
  }

  collected.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  const reviewsCount = collected.length;
  const averageRating =
    reviewsCount > 0
      ? Number((collected.reduce((acc, item) => acc + item.rating, 0) / reviewsCount).toFixed(1))
      : 0;
  return { reviews: collected, averageRating, reviewsCount };
}

/**
 * 15. Fetch payout / withdrawal requests for an astrologer from Firestore (`payout_requests`)
 */
export async function fetchAstrologerPayouts(
  astrologerId: string
): Promise<Array<Record<string, any>>> {
  if (!astrologerId) return [];
  try {
    const queryBody = {
      structuredQuery: {
        from: [{ collectionId: 'payout_requests' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'astrologerId' },
            op: 'EQUAL',
            value: { stringValue: astrologerId },
          },
        },
        limit: 40,
      },
    };
    const res = await fetch(`${FIRESTORE_BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(queryBody),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    const docs = rows.filter((r) => r.document).map((r) => parseFirestoreDoc(r.document));
    docs.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    return docs;
  } catch {
    return [];
  }
}

/**
 * 16. Submit a real withdrawal request to Firestore (`payout_requests`)
 */
export async function createAstrologerWithdrawalRequest(params: {
  astrologerId: string;
  astrologerName: string;
  amount: number;
}): Promise<boolean> {
  if (!params.astrologerId || params.amount <= 0) return false;
  const docId = `payout_${params.astrologerId}_${Date.now()}`;
  const createdAt = new Date().toISOString();
  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/payout_requests?documentId=${encodeURIComponent(docId)}&key=${FIREBASE_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            id: { stringValue: docId },
            astrologerId: { stringValue: params.astrologerId },
            astrologerName: { stringValue: params.astrologerName },
            amount: { doubleValue: Number(params.amount) },
            status: { stringValue: 'pending' },
            createdAt: { stringValue: createdAt },
          },
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}


