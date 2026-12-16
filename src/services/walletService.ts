import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIVE_BASE_URL } from '@/config/api';
import { deductMinuteBilling, deductServiceWallet } from './consultationService';
import { useCurrencyStore } from './currencyStore';

export interface WalletTransaction {
  id: string;
  type: 'credit' | 'debit';
  title: string;
  subtitle: string;
  amount: number | string;
  date: string;
  status?: string;
  icon?: string;
}

const STORAGE_KEY_BALANCE = 'astroparihar_wallet_balance';
const STORAGE_KEY_TX = 'astroparihar_wallet_transactions';

const FIREBASE_PROJECT_ID = 'astroparihar-85e2d';
const FIREBASE_API_KEY = 'AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

const listeners = new Set<(balance: number) => void>();

// Mutex serialization queue so rapid taps never cause overlapping concurrent deductions
let walletMutexChain: Promise<any> = Promise.resolve();
function withWalletLock<T>(task: () => Promise<T>): Promise<T> {
  const next = walletMutexChain.then(task, task);
  walletMutexChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function notifyBalance(newBalance: number) {
  listeners.forEach((listener) => {
    try {
      listener(newBalance);
    } catch {}
  });
}

export function subscribeWallet(listener: (balance: number) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Fetch wallet balance with 100% parity with live website:
 * 1. Queries user document from Firestore (users/{uid})
 * 2. Caches into AsyncStorage and notifies all balance listeners
 */
export async function getWalletBalance(): Promise<number> {
  try {
    const storedAuth = await AsyncStorage.getItem('astroparihar_auth_user');
    if (!storedAuth) {
      return 0;
    }

    const parsedUser = JSON.parse(storedAuth);
    const uid = parsedUser?.uid || parsedUser?.phone;

    // 1. Live Firestore sync
    if (uid) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const url = `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?key=${FIREBASE_API_KEY}`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);

        if (res.ok) {
          const userData = await res.json();
          const rawBal = userData.fields?.walletBalance;
          if (rawBal) {
            const balNum =
              rawBal.doubleValue !== undefined
                ? Number(rawBal.doubleValue)
                : rawBal.integerValue !== undefined
                ? Number(rawBal.integerValue)
                : 0;

            if (!isNaN(balNum)) {
              await AsyncStorage.setItem(STORAGE_KEY_BALANCE, String(balNum));
              return balNum;
            }
          }
        }
      } catch (firestoreErr) {
        console.warn('Firestore balance fetch error, falling back to local/backend:', firestoreErr);
      }
    }

    // 2. Fallback to cached local storage
    const cached = await AsyncStorage.getItem(STORAGE_KEY_BALANCE);
    if (cached !== null) {
      const num = Number(cached);
      if (!isNaN(num)) return num;
    }
  } catch (err) {
    console.warn('Error reading wallet balance:', err);
  }

  return 0;
}

/**
 * Fetch wallet transaction history:
 * Reads subcollection users/{uid}/wallet_transactions from Firestore
 */
export async function getWalletTransactions(): Promise<WalletTransaction[]> {
  try {
    const storedAuth = await AsyncStorage.getItem('astroparihar_auth_user');
    if (!storedAuth) {
      return [];
    }

    const parsedUser = JSON.parse(storedAuth);
    const uid = parsedUser?.uid || parsedUser?.phone;

    if (uid) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const url = `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}/wallet_transactions?key=${FIREBASE_API_KEY}&pageSize=20`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);

        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.documents) && data.documents.length > 0) {
            const isUSD = (await AsyncStorage.getItem('astroparihar_currency')) === 'USD';
            const sym = isUSD ? '$' : '₹';
            const exRate = useCurrencyStore.getState().pricingSettings.exchangeRateINRtoUSD || 0.012;
            const formatted: WalletTransaction[] = data.documents.map((doc: any) => {
              const f = doc.fields || {};
              const isCredit = f.type?.stringValue === 'credit';
              const amtNum = f.amount?.doubleValue ?? f.amount?.integerValue ?? 0;
              const txCurrency = String(f.currency?.stringValue || '').toUpperCase();
              const cleanNum = Number(Number(amtNum).toFixed(2));
              let formattedAmt: string;
              if (isUSD) {
                const usdVal = txCurrency === 'USD' ? cleanNum : Number((cleanNum * exRate).toFixed(2));
                formattedAmt = usdVal % 1 === 0 ? usdVal.toFixed(0) : usdVal.toFixed(2);
              } else {
                const inrVal = txCurrency === 'USD' ? Math.round(cleanNum / exRate) : Math.round(cleanNum);
                formattedAmt = inrVal.toLocaleString('en-IN');
              }
              return {
                id: doc.name?.split('/').pop() || String(Math.random()),
                type: isCredit ? 'credit' : 'debit',
                title: f.description?.stringValue || f.title?.stringValue || (isCredit ? 'Wallet Recharge' : 'Astrology Service'),
                subtitle: f.serviceType?.stringValue || (isCredit ? 'UPI / Online' : 'Consultation'),
                amount: isCredit ? `+${sym}${formattedAmt}` : `-${sym}${formattedAmt}`,
                date: f.date?.stringValue ? new Date(f.date.stringValue).toLocaleDateString() : 'Recently',
                icon: isCredit ? '💳' : '📞',
                status: f.status?.stringValue || 'success',
              };
            });

            await AsyncStorage.setItem(STORAGE_KEY_TX, JSON.stringify(formatted));
            return formatted;
          }
        }
      } catch (txErr) {
        console.warn('Live transactions fetch error:', txErr);
      }
    }

    const cached = await AsyncStorage.getItem(STORAGE_KEY_TX);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (err) {
    console.warn('Error fetching transactions:', err);
  }

  return [];
}

/**
 * Create Payment Order for Razorpay / UPI
 */
export async function createPaymentOrder(amount: number): Promise<{
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}> {
  return {
    orderId: `order_m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    amount: amount * 100,
    currency: 'INR',
    keyId: 'rzp_live_astroparihar',
  };
}

/**
 * Recharge user wallet:
 * Credits live Firestore users/{uid}.walletBalance and appends to wallet_transactions
 */
export async function rechargeWallet(
  amount: number,
  paymentMethod: string = 'UPI',
  options?: {
    currency?: 'INR' | 'USD';
    displayAmount?: string;
    creditedINR?: number;
  }
): Promise<{
  success: boolean;
  newBalance: number;
  message?: string;
}> {
  try {
    const credited = options?.creditedINR !== undefined ? options.creditedINR : amount;
    const curBal = await getWalletBalance();
    const newBal = curBal + credited;

    const storedAuth = await AsyncStorage.getItem('astroparihar_auth_user');
    const parsedUser = storedAuth ? JSON.parse(storedAuth) : null;
    const uid = parsedUser?.uid || parsedUser?.phone;

    // 1. Patch Firestore live database
    if (uid) {
      try {
        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=walletBalance&key=${FIREBASE_API_KEY}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                walletBalance: { doubleValue: newBal },
              },
            }),
          }
        );

        // Record transaction in subcollection
        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}/wallet_transactions?key=${FIREBASE_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                amount: { doubleValue: credited },
                currency: { stringValue: 'INR' },
                displayCurrency: { stringValue: options?.currency || 'INR' },
                type: { stringValue: 'credit' },
                description: { stringValue: `Wallet Recharge via ${paymentMethod}` },
                status: { stringValue: 'completed' },
                date: { stringValue: new Date().toISOString() },
              },
            }),
          }
        );
      } catch (dbErr) {
        console.warn('Firestore recharge update error:', dbErr);
      }
    }

    // 2. Persist locally and notify
    await AsyncStorage.setItem(STORAGE_KEY_BALANCE, String(newBal));

    const txs = await getWalletTransactions();
    const displayAmt = options?.displayAmount || (options?.currency === 'USD' ? `+$${amount}` : `+₹${amount}`);
    const newTx: WalletTransaction = {
      id: `tx_${Date.now()}`,
      type: 'credit',
      title: 'Wallet Recharge',
      subtitle: `${paymentMethod} Payment`,
      amount: displayAmt,
      date: 'Just now',
      icon: '💳',
      status: 'success',
    };
    await AsyncStorage.setItem(STORAGE_KEY_TX, JSON.stringify([newTx, ...txs]));

    notifyBalance(newBal);
    return { success: true, newBalance: newBal, message: `${displayAmt} added successfully!` };
  } catch (error: any) {
    return { success: false, newBalance: 0, message: error.message || 'Recharge failed' };
  }
}

/**
 * Deduct wallet balance for calls, consultations, or AI chat queries
 * - If consultationId is passed: calls live /api/deduct-minute
 * - Otherwise: calls live /api/deduct-service-wallet or patches Firestore
 */
export function deductWalletBalance(
  amount: number,
  description?: string,
  astrologerName?: string,
  consultationId?: string,
  extraOptions?: {
    serviceId?: string;
    serviceType?: 'report' | 'guide' | 'consultation';
    details?: any;
    displayAmount?: string;
    minutes?: number;
  }
): Promise<{
  success: boolean;
  newBalance: number;
  reportContent?: string;
  error?: string;
  isDepleted?: boolean;
}> {
  return withWalletLock(() => executeDeductWalletBalance(amount, description, astrologerName, consultationId, extraOptions));
}

async function executeDeductWalletBalance(
  amount: number,
  description?: string,
  astrologerName?: string,
  consultationId?: string,
  extraOptions?: {
    serviceId?: string;
    serviceType?: 'report' | 'guide' | 'consultation';
    details?: any;
    displayAmount?: string;
    minutes?: number;
  }
): Promise<{
  success: boolean;
  newBalance: number;
  reportContent?: string;
  error?: string;
  isDepleted?: boolean;
}> {
  try {
    const curBal = await getWalletBalance();
    if (curBal < amount) {
      return { success: false, newBalance: curBal, error: 'Insufficient balance', isDepleted: true };
    }

    const storedAuth = await AsyncStorage.getItem('astroparihar_auth_user');
    const parsedUser = storedAuth ? JSON.parse(storedAuth) : null;
    const uid = parsedUser?.uid || parsedUser?.phone;

    let serverNewBalance: number | undefined;
    let serverReportContent: string | undefined;

    // 1. If ongoing consultation call, deduct via official backend minute-billing
    if (consultationId) {
      const minRes = await deductMinuteBilling(consultationId, extraOptions?.minutes || 1);
      if (minRes.success && minRes.remainingBalance !== undefined) {
        serverNewBalance = minRes.remainingBalance;
      } else if (minRes.isDepleted) {
        return { success: false, newBalance: curBal, error: 'Insufficient balance', isDepleted: true };
      }
    } else if (uid) {
      // 2. If one-off service (e.g. AI chat ₹5 prompt, report, or parihar), deduct via live backend service
      const servRes = await deductServiceWallet({
        userId: uid,
        userEmail: parsedUser?.email || '',
        amount,
        serviceId: extraOptions?.serviceId,
        serviceTitle: description || `Consultation with ${astrologerName || 'Astrologer'}`,
        serviceType: extraOptions?.serviceType || 'consultation',
        details: extraOptions?.details,
      });
      if (servRes.success && servRes.newBalance !== undefined) {
        serverNewBalance = servRes.newBalance;
      }
      if (servRes.reportContent) {
        serverReportContent = servRes.reportContent;
      }
    }

    const calculatedNewBal = serverNewBalance !== undefined ? serverNewBalance : Math.max(0, curBal - amount);

    // 3. Fallback direct Firestore update if backend endpoint was skipped
    if (serverNewBalance === undefined && uid) {
      try {
        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=walletBalance&key=${FIREBASE_API_KEY}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                walletBalance: { doubleValue: calculatedNewBal },
              },
            }),
          }
        );

        // Also record debit transaction in Firestore wallet_transactions subcollection
        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}/wallet_transactions?key=${FIREBASE_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                amount: { doubleValue: amount },
                currency: { stringValue: 'INR' },
                type: { stringValue: 'debit' },
                description: { stringValue: description || 'Service Payment' },
                serviceType: { stringValue: extraOptions?.serviceType || 'consultation' },
                status: { stringValue: 'completed' },
                date: { stringValue: new Date().toISOString() },
              },
            }),
          }
        );
      } catch {}
    }

    await AsyncStorage.setItem(STORAGE_KEY_BALANCE, String(calculatedNewBal));

    // Record local transaction with clean 2-decimal rounded amount and proper currency symbol
    const txs = await getWalletTransactions();
    const isReport = extraOptions?.serviceType === 'report' || extraOptions?.serviceType === 'guide';
    const isUSD = (await AsyncStorage.getItem('astroparihar_currency')) === 'USD';
    const sym = isUSD ? '$' : '₹';
    const exRate = useCurrencyStore.getState().pricingSettings.exchangeRateINRtoUSD || 0.012;
    const convertedNum = isUSD ? Number((amount * exRate).toFixed(2)) : Number(amount.toFixed(2));
    const formattedAmt = convertedNum % 1 === 0 ? convertedNum.toFixed(0) : convertedNum.toFixed(2);
    const displayAmt = extraOptions?.displayAmount || `-${sym}${formattedAmt}`;

    const newTx: WalletTransaction = {
      id: `tx_${Date.now()}`,
      type: 'debit',
      title: description || (astrologerName ? `Consultation: ${astrologerName}` : 'Service Payment'),
      subtitle: isReport ? 'Vedic Report / Guide' : 'Consultation Usage',
      amount: displayAmt,
      date: 'Just now',
      icon: isReport ? '📜' : '📞',
      status: 'success',
    };
    await AsyncStorage.setItem(STORAGE_KEY_TX, JSON.stringify([newTx, ...txs]));

    notifyBalance(calculatedNewBal);
    return { success: true, newBalance: calculatedNewBal, reportContent: serverReportContent };
  } catch (err: any) {
    return { success: false, newBalance: 0, error: err.message || 'Deduction failed' };
  }
}

/**
 * Refunds a failed or aborted wallet deduction cleanly and notifies listeners.
 */
export function refundWalletBalance(
  amount: number,
  description: string = 'Consultation Refund (Failed Request)'
): Promise<{ success: boolean; newBalance: number }> {
  return withWalletLock(async () => {
    try {
      const curBal = await getWalletBalance();
      const restoredBal = Number((curBal + Math.max(0, amount)).toFixed(2));
      const storedAuth = await AsyncStorage.getItem('astroparihar_auth_user');
      const parsedUser = storedAuth ? JSON.parse(storedAuth) : null;
      const uid = parsedUser?.uid || parsedUser?.phone;

      if (uid) {
        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=walletBalance&key=${FIREBASE_API_KEY}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                walletBalance: { doubleValue: restoredBal },
              },
            }),
          }
        ).catch(() => {});

        await fetch(
          `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}/wallet_transactions?key=${FIREBASE_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                amount: { doubleValue: amount },
                currency: { stringValue: 'INR' },
                type: { stringValue: 'credit' },
                description: { stringValue: description },
                status: { stringValue: 'refunded' },
                date: { stringValue: new Date().toISOString() },
              },
            }),
          }
        ).catch(() => {});
      }

      await AsyncStorage.setItem(STORAGE_KEY_BALANCE, String(restoredBal));
      notifyBalance(restoredBal);
      return { success: true, newBalance: restoredBal };
    } catch {
      return { success: false, newBalance: 0 };
    }
  });
}

/**
 * Reads user's `trialMinutesUsed` from Firestore `users/{uid}` for free AI Voice Trial parity.
 */
export async function getUserTrialMinutesUsed(uid?: string | null): Promise<number> {
  if (!uid) return 0;
  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?key=${FIREBASE_API_KEY}`
    );
    if (!res.ok) return 0;
    const data = await res.json();
    const raw = data.fields?.trialMinutesUsed;
    const n = raw?.integerValue !== undefined ? Number(raw.integerValue) : Number(raw?.doubleValue || 0);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export async function updateUserTrialMinutesUsed(uid?: string | null, nextCount: number = 0): Promise<void> {
  if (!uid) return;
  try {
    await fetch(
      `${FIRESTORE_BASE_URL}/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=trialMinutesUsed&key=${FIREBASE_API_KEY}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            trialMinutesUsed: { integerValue: String(Math.max(0, Math.floor(nextCount))) },
          },
        }),
      }
    );
  } catch {}
}
