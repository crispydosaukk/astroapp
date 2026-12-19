import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton } from '@/components/common';
import { PortalOverlay } from '@/components/overlays';
import { Text } from '@/components/Text';
import { API_ENDPOINTS } from '@/config/api';
import { AppUpdateCmsConfig, DEFAULT_APP_SCREENS_CMS } from '@/services/appScreensCmsDefaults';
import { useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import { AppColors, withAlpha } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';
import { useLanguageStore } from '@/theme/languageStore';

function parseSemver(v?: string | null): number[] {
  if (!v) return [0, 0, 0];
  const clean = String(v).trim().replace(/^v/i, '').split(/[-+]/)[0];
  return clean.split('.').map((part) => {
    const n = parseInt(part, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

function compareSemver(a?: string | null, b?: string | null): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function isValidIosStoreUrl(url?: string | null): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  if (/apps\.apple\.com|itunes\.apple\.com/i.test(clean)) {
    return /\/id\d+/i.test(clean);
  }
  return /^https?:\/\/.+/i.test(clean);
}

function normalizeIosUpdateFields(params: {
  targetLatest: string;
  minSupported: string;
  url: string;
}): { targetLatest: string; minSupported: string; url: string } {
  const cleanUrl = (params.url || '').trim();
  const isLegacyPlaceholderUrl =
    !cleanUrl ||
    cleanUrl === 'https://apps.apple.com/app/astroparihar' ||
    (/apps\.apple\.com|itunes\.apple\.com/i.test(cleanUrl) && !/\/id\d+/i.test(cleanUrl));

  if (!isLegacyPlaceholderUrl) {
    return {
      targetLatest: params.targetLatest,
      minSupported: params.minSupported,
      url: cleanUrl,
    };
  }

  return {
    targetLatest: params.targetLatest === '2.5.6' ? '1.0.16' : params.targetLatest,
    minSupported: params.minSupported === '2.0.0' ? '1.0.0' : params.minSupported,
    url: '',
  };
}

const UPDATE_DISMISS_STORAGE_KEY = 'astroparihar_update_dismissed_v1';
const OPTIONAL_DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

function getInstalledAppVersion(): string {
  const nativeAppVer = Application.nativeApplicationVersion;
  const legacyConstVer = (Constants as any)?.nativeAppVersion as string | undefined;
  const expoVer = Constants.expoConfig?.version;
  return (nativeAppVer || legacyConstVer || expoVer || '1.0.22').trim();
}

export function AppUpdateModal() {
  const colors = useThemeColors();
  const cmsAppUpdate = useAppScreensCmsStore((s) => s.config.appUpdate);
  const installedVersion = useMemo(() => getInstalledAppVersion(), []);

  const [visible, setVisible] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string>('');
  const [isForced, setIsForced] = useState(false);
  const [storeUrl, setStoreUrl] = useState<string>('');
  const [modalConfig, setModalConfig] = useState<AppUpdateCmsConfig>(
    cmsAppUpdate || DEFAULT_APP_SCREENS_CMS.appUpdate
  );

  const dismissedVersionRef = useRef<string | null>(null);
  const dismissedUntilRef = useRef<number>(0);
  const dismissHydratedRef = useRef<boolean>(false);
  const lastCheckAtRef = useRef<number>(0);

  const evaluateUpdateState = useCallback(
    async (params: {
      cfg: AppUpdateCmsConfig;
      targetLatest: string;
      minSupported: string;
      url: string;
      forcedFlag?: boolean;
    }) => {
      const { cfg, targetLatest, minSupported, url, forcedFlag } = params;
      if (!cfg || cfg.enabled === false) {
        setVisible(false);
        return;
      }
      const hasNewer = Boolean(targetLatest && compareSemver(targetLatest, installedVersion) > 0);
      if (!hasNewer) {
        setVisible(false);
        return;
      }
      const mustForce = Boolean(
        forcedFlag ||
        cfg.forceUpdate ||
        (minSupported && compareSemver(minSupported, installedVersion) > 0)
      );

      if (!mustForce && !dismissHydratedRef.current) {
        dismissHydratedRef.current = true;
        try {
          const raw = await AsyncStorage.getItem(UPDATE_DISMISS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.version && Number(parsed?.until) > Date.now()) {
              dismissedVersionRef.current = String(parsed.version);
              dismissedUntilRef.current = Number(parsed.until);
            }
          }
        } catch { }
      }

      setModalConfig(cfg);
      setLatestVersion(targetLatest);
      setIsForced(mustForce);
      setStoreUrl(url);

      const isSuppressedForVersion =
        !mustForce &&
        dismissedVersionRef.current === targetLatest &&
        Date.now() < dismissedUntilRef.current;

      if (mustForce || !isSuppressedForVersion) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    },
    [installedVersion]
  );

  // React immediately when CMS store updates
  useEffect(() => {
    const cfg = cmsAppUpdate || DEFAULT_APP_SCREENS_CMS.appUpdate;
    const isIos = Platform.OS === 'ios';
    const rawLatest = isIos ? cfg.latestIosVersion : cfg.latestAndroidVersion;
    const rawMin = isIos ? cfg.minSupportedIosVersion : cfg.minSupportedAndroidVersion;
    const rawUrl = isIos ? cfg.iosStoreUrl : cfg.androidStoreUrl;
    const normalized = isIos
      ? normalizeIosUpdateFields({ targetLatest: rawLatest, minSupported: rawMin, url: rawUrl })
      : { targetLatest: rawLatest, minSupported: rawMin, url: rawUrl };
    evaluateUpdateState({
      cfg,
      targetLatest: normalized.targetLatest,
      minSupported: normalized.minSupported,
      url: normalized.url,
    });
  }, [cmsAppUpdate, evaluateUpdateState]);

  const checkLiveStoreVersion = useCallback(
    async (force = false) => {
      if (Platform.OS === 'web') return;
      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < 60_000) return;
      lastCheckAtRef.current = now;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const platform = Platform.OS === 'ios' ? 'ios' : 'android';
        const url = `${API_ENDPOINTS.versionCheck}?platform=${platform}&currentVersion=${encodeURIComponent(
          installedVersion
        )}&_t=${now}`;
        const res = await fetch(url, {
          signal: controller.signal,
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
        });
        clearTimeout(timeout);
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.success) return;

        const cfg: AppUpdateCmsConfig = {
          ...DEFAULT_APP_SCREENS_CMS.appUpdate,
          ...(data.config || {}),
        };
        const rawLatest =
          typeof data.latestVersion === 'string' && data.latestVersion
            ? data.latestVersion
            : platform === 'ios'
              ? cfg.latestIosVersion
              : cfg.latestAndroidVersion;
        const rawMin =
          typeof data.minSupportedVersion === 'string' && data.minSupportedVersion
            ? data.minSupportedVersion
            : platform === 'ios'
              ? cfg.minSupportedIosVersion
              : cfg.minSupportedAndroidVersion;
        const rawUrl =
          typeof data.storeUrl === 'string' && data.storeUrl
            ? data.storeUrl
            : platform === 'ios'
              ? cfg.iosStoreUrl
              : cfg.androidStoreUrl;

        const normalized =
          platform === 'ios'
            ? normalizeIosUpdateFields({ targetLatest: rawLatest, minSupported: rawMin, url: rawUrl })
            : { targetLatest: rawLatest, minSupported: rawMin, url: rawUrl };

        evaluateUpdateState({
          cfg,
          targetLatest: normalized.targetLatest,
          minSupported: normalized.minSupported,
          url: normalized.url,
          forcedFlag: Boolean(data.forceUpdate),
        });
      } catch {
        // Silently ignore transient offline / timeout errors
      } finally {
        clearTimeout(timeout);
      }
    },
    [evaluateUpdateState, installedVersion]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      checkLiveStoreVersion(true);
    }, 900);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkLiveStoreVersion(false);
      }
    });

    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [checkLiveStoreVersion]);

  const handleOpenStore = useCallback(async () => {
    const cleanStoreUrl = (storeUrl || '').trim();
    const fallbackUrl =
      Platform.OS === 'ios'
        ? isValidIosStoreUrl(cleanStoreUrl)
          ? cleanStoreUrl
          : 'https://astroparihar.com'
        : cleanStoreUrl || 'https://play.google.com/store/apps/details?id=com.astroparihar.app';

    if (Platform.OS === 'android') {
      const idMatch = fallbackUrl.match(/[?&]id=([^&]+)/);
      const pkg = idMatch?.[1] || 'com.astroparihar.app';
      const marketUrl = `market://details?id=${pkg}`;
      try {
        const canMarket = await Linking.canOpenURL(marketUrl);
        if (canMarket) {
          await Linking.openURL(marketUrl);
          return;
        }
      } catch { }
    }

    try {
      const supported = await Linking.canOpenURL(fallbackUrl);
      if (!supported) {
        const tr = useLanguageStore.getState().translateText;
        Alert.alert(
          tr('Store Link Unavailable'),
          tr('Please check the App Store or visit astroparihar.com for the latest version.')
        );
        return;
      }
      await Linking.openURL(fallbackUrl);
    } catch {
      const tr = useLanguageStore.getState().translateText;
      Alert.alert(
        tr('Unable to Open Store'),
        tr('Please check the App Store or visit astroparihar.com for the latest version.')
      );
    }
  }, [storeUrl]);

  const handleDismiss = useCallback(() => {
    if (isForced) return;
    const until = Date.now() + OPTIONAL_DISMISS_TTL_MS;
    dismissedVersionRef.current = latestVersion;
    dismissedUntilRef.current = until;
    dismissHydratedRef.current = true;
    AsyncStorage.setItem(
      UPDATE_DISMISS_STORAGE_KEY,
      JSON.stringify({ version: latestVersion, until })
    ).catch(() => { });
    setVisible(false);
  }, [isForced, latestVersion]);

  if (!visible) return null;

  const goldBg = withAlpha(AppColors.goldAccent, colors.isLight ? 0.14 : 0.18);
  const goldBorder = withAlpha(AppColors.goldAccent, 0.35);

  return (
    <PortalOverlay visible={visible} onRequestClose={isForced ? undefined : handleDismiss}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isForced ? undefined : handleDismiss}
        />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: goldBorder,
            },
          ]}
        >
          {/* Top Icon Badge */}
          <View style={[styles.iconWrap, { backgroundColor: goldBg, borderColor: goldBorder }]}>
            <AppIcon name="system-update" size={32} color={AppColors.goldAccent} />
          </View>

          {!!modalConfig.badge && (
            <View style={[styles.badgePill, { backgroundColor: goldBg, borderColor: goldBorder }]}>
              <Text style={[styles.badgeText, { color: AppColors.goldAccent }]}>
                {modalConfig.badge}
              </Text>
            </View>
          )}

          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {modalConfig.title || 'Update Available'}
          </Text>

          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {modalConfig.subtitle}
          </Text>

          {/* Version Comparison Chip */}
          <View
            style={[
              styles.versionPill,
              {
                backgroundColor: colors.isLight ? '#F8F4EC' : withAlpha('#FFFFFF', 0.05),
                borderColor: colors.divider,
              },
            ]}
          >
            <Text style={[styles.versionMeta, { color: colors.textMuted }]}>
              Current: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>v{installedVersion}</Text>
            </Text>
            <AppIcon name="arrow-forward" size={14} color={AppColors.goldAccent} />
            <Text style={[styles.versionMeta, { color: colors.textMuted }]}>
              New: <Text style={{ color: AppColors.goldAccent, fontWeight: '800' }}>v{latestVersion}</Text>
            </Text>
          </View>

          {/* What's New Changelog */}
          {!!modalConfig.releaseNotes?.trim() && (
            <View
              style={[
                styles.notesBox,
                {
                  backgroundColor: colors.isLight ? '#FAF6EE' : withAlpha('#FFFFFF', 0.04),
                  borderColor: colors.divider,
                },
              ]}
            >
              <Text style={[styles.notesHeader, { color: colors.textPrimary }]}>
                {modalConfig.whatsNewTitle || "What's New"}
              </Text>
              <ScrollView style={{ maxHeight: 130 }} showsVerticalScrollIndicator={false}>
                <Text style={[styles.notesBody, { color: colors.textSecondary }]}>
                  {modalConfig.releaseNotes}
                </Text>
              </ScrollView>
            </View>
          )}

          {isForced && !!modalConfig.forceUpdateNotice && (
            <View
              style={[
                styles.forceBanner,
                {
                  backgroundColor: withAlpha('#D97706', 0.12),
                  borderColor: withAlpha('#D97706', 0.35),
                },
              ]}
            >
              <AppIcon name="info" size={15} color="#D97706" />
              <Text style={[styles.forceText, { color: colors.isLight ? '#92400E' : '#FCD34D' }]}>
                {modalConfig.forceUpdateNotice}
              </Text>
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.actions}>
            <ElevatedButton
              label={modalConfig.updateButtonText || 'Update Now'}
              onPress={handleOpenStore}
              paddingV={14}
              fontSize={15}
            />
            {!isForced && (
              <Pressable onPress={handleDismiss} style={styles.laterBtn}>
                <Text style={[styles.laterText, { color: colors.textMuted }]}>
                  {modalConfig.laterButtonText || 'Maybe Later'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </PortalOverlay>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 6, 8, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 390,
    borderRadius: 24,
    borderWidth: 1.2,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.32,
    shadowRadius: 26,
    elevation: 18,
  },
  iconWrap: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  badgePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 14,
  },
  versionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  versionMeta: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  notesBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  notesHeader: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 6,
  },
  notesBody: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  forceBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  forceText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  actions: {
    width: '100%',
    gap: 8,
  },
  laterBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
