import { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter, NativeEventEmitter, NativeModules, Platform } from 'react-native';

interface OtpRetrieverNativeModule {
  startListening?: () => Promise<boolean>;
  stopListening?: () => Promise<boolean>;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
}

export interface OtpReceivedPayload {
  otp?: string;
  message?: string;
}

const OtpRetrieverNative: OtpRetrieverNativeModule | undefined =
  Platform.OS === 'android' ? NativeModules.OtpRetriever : undefined;

const EVENT_OTP_RECEIVED = 'OtpAutoFetchReceived';
const EVENT_OTP_STATUS = 'OtpAutoFetchStatus';

/**
 * Extracts the verification OTP code from an SMS message or native payload.
 * Prefers digits adjacent to OTP keywords and respects preferredLength (4 or 6) when given.
 */
export function extractOtpCode(payload: string | OtpReceivedPayload | null | undefined, preferredLength?: 4 | 6): string {
  if (!payload) return '';

  const rawMessage = typeof payload === 'string' ? payload : payload.message || '';
  const directOtp = typeof payload === 'string' ? '' : (payload.otp || '').replace(/\D/g, '');

  if (rawMessage) {
    // 1. Contextual match near OTP / code / PIN keywords (preferred exact length first)
    if (preferredLength) {
      const exactContextMatch = rawMessage.match(
        new RegExp(`(?:otp|code|pin|verification|passcode|is|:)[^\\d]{0,16}(\\d{${preferredLength}})\\b`, 'i')
      );
      if (exactContextMatch?.[1]) {
        return exactContextMatch[1];
      }
    }

    const generalContextMatch = rawMessage.match(
      /(?:otp|code|pin|verification|passcode|is|:)[^\d]{0,16}(\d{4,6})\b/i
    );
    if (generalContextMatch?.[1]) {
      return preferredLength ? generalContextMatch[1].slice(0, preferredLength) : generalContextMatch[1];
    }

    // 2. Exact preferred length standalone token
    if (preferredLength) {
      const exactMatch = rawMessage.match(new RegExp(`\\b(\\d{${preferredLength}})\\b`));
      if (exactMatch?.[1]) {
        return exactMatch[1];
      }
    }

    // 3. First 4-6 digit standalone token
    const fallbackMatch = rawMessage.match(/\b(\d{4,6})\b/);
    if (fallbackMatch?.[1]) {
      return preferredLength ? fallbackMatch[1].slice(0, preferredLength) : fallbackMatch[1];
    }
  }

  if (directOtp.length >= 4) {
    return preferredLength ? directOtp.slice(0, preferredLength) : directOtp.slice(0, 6);
  }

  return '';
}

export interface UseOtpAutoFetchOptions {
  enabled: boolean;
  preferredLength?: 4 | 6;
  resetKey?: number;
  onOtpReceived: (otp: string) => void;
}

/**
 * Starts Android SMS User Consent auto-fetch while `enabled` is true.
 * Safe no-op on iOS / Web where OS-native `oneTimeCode` keyboard autofill handles SMS OTP.
 */
export function useOtpAutoFetch({
  enabled,
  preferredLength,
  resetKey = 0,
  onOtpReceived,
}: UseOtpAutoFetchOptions) {
  const [isListening, setIsListening] = useState(false);
  const [autoFilled, setAutoFilled] = useState(false);
  const callbackRef = useRef(onOtpReceived);
  callbackRef.current = onOtpReceived;

  const startNativeListener = useCallback(async () => {
    if (Platform.OS !== 'android' || !OtpRetrieverNative?.startListening) {
      return false;
    }
    try {
      const started = await OtpRetrieverNative.startListening();
      setIsListening(Boolean(started));
      return Boolean(started);
    } catch {
      setIsListening(false);
      return false;
    }
  }, []);

  const stopNativeListener = useCallback(async () => {
    setIsListening(false);
    if (Platform.OS !== 'android' || !OtpRetrieverNative?.stopListening) {
      return;
    }
    try {
      await OtpRetrieverNative.stopListening();
    } catch {
      // Ignore cleanup failures
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setAutoFilled(false);
      stopNativeListener();
      return;
    }

    setAutoFilled(false);

    if (Platform.OS !== 'android' || !OtpRetrieverNative) {
      return;
    }

    const emitter =
      typeof OtpRetrieverNative.addListener === 'function'
        ? new NativeEventEmitter(OtpRetrieverNative as any)
        : DeviceEventEmitter;

    const receivedSub = emitter.addListener(EVENT_OTP_RECEIVED, (payload: OtpReceivedPayload) => {
      const code = extractOtpCode(payload, preferredLength);
      if (code.length >= 4) {
        setAutoFilled(true);
        setIsListening(false);
        callbackRef.current(code);
      }
    });

    const statusSub = emitter.addListener(EVENT_OTP_STATUS, (payload: { status?: string }) => {
      if (payload?.status === 'timeout' || payload?.status === 'denied' || payload?.status === 'unavailable') {
        setIsListening(false);
      } else if (payload?.status === 'listening') {
        setIsListening(true);
      }
    });

    startNativeListener();

    return () => {
      receivedSub.remove();
      statusSub.remove();
      stopNativeListener();
    };
  }, [enabled, preferredLength, resetKey, startNativeListener, stopNativeListener]);

  const restartListening = useCallback(() => {
    setAutoFilled(false);
    if (enabled) {
      void startNativeListener();
    }
  }, [enabled, startNativeListener]);

  return {
    isListening,
    autoFilled,
    restartListening,
  };
}
