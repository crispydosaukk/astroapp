import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppBar } from '@/components/AppBar';
import { AppIcon } from '@/components/AppIcon';
import { ElevatedButton } from '@/components/common';
import { BottomSheet, showSnackBar } from '@/components/overlays';
import { TabBar, TabPager } from '@/components/Tabs';
import { Text } from '@/components/Text';
import { AppRoutes, go, pop } from '@/navigation/routes';
import { withAlpha } from '@/theme/colors';
import { useThemeColors } from '@/theme/themeStore';
import { useAuthStore } from '@/features/auth/authStore';
import { useCurrencyStore } from '@/services/currencyStore';
import { fillCmsTemplate, useAppScreensCmsStore } from '@/services/appScreensCmsStore';
import {
  getWalletBalance,
  getWalletTransactions,
  rechargeWallet,
  subscribeWallet,
  WalletTransaction,
} from '@/services/walletService';

function WalletStat({ value, label, colors }: { value: string; label: string; colors: any }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 10 }}>{label}</Text>
    </View>
  );
}

/**
 * Parse any raw transaction amount (number or string like '-₹0.44999999999999996' or '-$0.45' or '5')
 * into a clean float.
 */
function parseTxAmount(raw: number | string | undefined | null): number {
  if (typeof raw === 'number') return isNaN(raw) ? 0 : Math.abs(raw);
  if (!raw) return 0;
  const match = String(raw).match(/(\d+(\.\d+)?)/);
  if (!match) return 0;
  const val = parseFloat(match[0]);
  return isNaN(val) ? 0 : val;
}

/**
 * Format a transaction amount cleanly:
 * - Rounds floating point precision noise (e.g., 0.44999999999999996 -> 0.45).
 * - Displays 2 decimal places if there are decimals (e.g., $0.45, ₹37.50, $6.34).
 * - Displays integer if whole (e.g. ₹5, $5).
 * - Uses the active currency symbol (₹ or $).
 */
function formatTransactionAmount(
  rawAmount: number | string | undefined | null,
  type: 'credit' | 'debit',
  currencyCode: 'INR' | 'USD' = 'USD',
  currencySymbol: string = '$'
): string {
  const sign = type === 'credit' ? '+' : '-';
  if (rawAmount === undefined || rawAmount === null || rawAmount === '') {
    return `${sign}${currencySymbol}0.00`;
  }

  let num = 0;
  const str = String(rawAmount);

  const match = str.replace(/,/g, '').match(/(\d+(\.\d+)?)/);
  if (match) {
    num = parseFloat(match[0]);
  }

  if (isNaN(num)) return `${sign}${currencySymbol}0.00`;

  const hadRupee = str.includes('₹');
  const hadDollar = str.includes('$');

  if (currencyCode === 'USD') {
    let finalUSD = num;
    if (hadRupee || (!hadDollar && num >= 5)) {
      finalUSD = Number((num * 0.012).toFixed(2));
    }
    finalUSD = Number(finalUSD.toFixed(2));
    const formatted = finalUSD.toLocaleString('en-US', {
      minimumFractionDigits: finalUSD % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return `${sign}$${formatted}`;
  } else {
    let finalINR = num;
    // Only convert USD->INR when explicitly denominated in '$'; small INR amounts (e.g. ₹1) stay INR
    if (hadDollar && !hadRupee) {
      finalINR = Number((num / 0.012).toFixed(2));
    }
    finalINR = Number(finalINR.toFixed(2));
    const formatted = finalINR.toLocaleString('en-IN', {
      minimumFractionDigits: finalINR % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return `${sign}₹${formatted}`;
  }
}

export default function WalletScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const cms = useAppScreensCmsStore((s) => s.config.wallet);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUser = useAuthStore((s) => s.user);
  const isAuth = Boolean(isAuthenticated && authUser && (authUser.uid || authUser.phone));

  const {
    currencyCode,
    currencySymbol,
    formatPrice,
    setCurrencyCode,
    getRechargeOptions,
  } = useCurrencyStore();

  const rechargeOptions = getRechargeOptions();

  const [tab, setTab] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(2); // default to 3rd package
  const [sheet, setSheet] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [gridW, setGridW] = useState(0);

  const activeOption = rechargeOptions[selectedIdx] || rechargeOptions[0];

  // Dynamic Total Spent calculated from all debit transactions in the active currency
  const totalSpentNum = transactions
    .filter((tx) => tx.type === 'debit')
    .reduce((sum, tx) => {
      const amtStr = formatTransactionAmount(tx.amount, 'debit', currencyCode, currencySymbol);
      const match = amtStr.replace(/,/g, '').match(/(\d+(\.\d+)?)/);
      const val = match ? parseFloat(match[0]) : 0;
      return sum + (isNaN(val) ? 0 : val);
    }, 0);

  // Dynamic Total Added from credit transactions (or fallback to balance)
  const totalAddedFromTxs = transactions
    .filter((tx) => tx.type === 'credit')
    .reduce((sum, tx) => {
      const amtStr = formatTransactionAmount(tx.amount, 'credit', currencyCode, currencySymbol);
      const match = amtStr.replace(/,/g, '').match(/(\d+(\.\d+)?)/);
      const val = match ? parseFloat(match[0]) : 0;
      return sum + (isNaN(val) ? 0 : val);
    }, 0);

  const formatStatValue = (val: number) => {
    if (isNaN(val) || val <= 0) return `${currencySymbol}0`;
    const locale = currencyCode === 'INR' ? 'en-IN' : 'en-US';
    const formatted = val.toLocaleString(locale, {
      minimumFractionDigits: val % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return `${currencySymbol}${formatted}`;
  };

  const totalSpentDisplay = formatStatValue(totalSpentNum);
  const totalAddedDisplay = isAuth
    ? (totalAddedFromTxs > 0 ? formatStatValue(totalAddedFromTxs) : formatPrice(balance))
    : `${currencySymbol}0`;

  useEffect(() => {
    let isMounted = true;
    if (isAuth) {
      getWalletBalance().then((b) => {
        if (isMounted) setBalance(b);
      });
      getWalletTransactions().then((txs) => {
        if (isMounted) setTransactions(txs);
      });
    } else {
      setBalance(0);
      setTransactions([]);
    }

    const unsub = subscribeWallet((b) => {
      if (isMounted) {
        setBalance(isAuth ? b : 0);
        if (isAuth) {
          getWalletTransactions().then((txs) => {
            if (isMounted) setTransactions(txs);
          });
        }
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [isAuth]);

  const handleRecharge = async (method: string) => {
    if (!isAuth) {
      setSheet(false);
      showSnackBar('Please sign in to recharge your wallet', '#CF4444');
      go(AppRoutes.signInScreen);
      return;
    }
    setIsProcessing(true);
    try {
      const res = await rechargeWallet(activeOption.value, method, {
        currency: currencyCode,
        displayAmount: `+${activeOption.amount}`,
        creditedINR: activeOption.valueINR,
      });
      setSheet(false);
      if (res.success) {
        setBalance(res.newBalance);
        showSnackBar(`${activeOption.amount} added via ${method}! New balance: ${formatPrice(res.newBalance)}`, colors.surfaceVariant);
        getWalletTransactions().then(setTransactions);
      } else {
        showSnackBar('Recharge failed. Please try again.', '#CF4444');
      }
    } catch {
      showSnackBar('Payment failed. Please try again.', '#CF4444');
    } finally {
      setIsProcessing(false);
    }
  };

  const cell = gridW > 0 ? (gridW - 20) / 3 : 0;

  const paymentMethodsList = currencyCode === 'INR' ? cms.paymentMethodsInr : cms.paymentMethodsUsd;
  const checkoutMethodsList = currencyCode === 'INR' ? cms.checkoutSheet.methodsInr : cms.checkoutSheet.methodsUsd;
  const addMoneyLabel = fillCmsTemplate(cms.addButtonTemplate, { amount: activeOption.amount });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="wallet.screen">
      <AppBar
        title={cms.headerTitle}
        onBack={pop}
        testIDPrefix="wallet"
        backgroundColor={colors.background}
        backColor={colors.textPrimary}
        bottom={
          <TabBar
            testIDPrefix="wallet.tab"
            tabs={[cms.tabs.wallet, cms.tabs.transactions]}
            index={tab}
            onChange={setTab}
            indicatorStyle="underline"
            indicatorColor={colors.goldAccent}
            labelColor={colors.goldAccent}
            unselectedLabelColor={colors.textMuted}
            fontSize={13}
            fontWeight="700"
          />
        }
      />
      <TabPager index={tab} onChange={setTab}>
        {[
          <ScrollView key="wallet" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: Math.max(150, insets.bottom + 90) }}>
            <LinearGradient
              colors={
                colors.isLight
                  ? ['#FFF9F0', '#F2E9DE']
                  : [withAlpha(colors.goldAccent, 25), colors.surfaceVariant]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                padding: 24,
                borderRadius: 24,
                borderWidth: 1,
                borderColor: colors.cardBorder,
                alignItems: 'center',
                shadowColor: colors.goldAccent,
                shadowOpacity: colors.isLight ? 0.08 : 0.2,
                shadowRadius: 10,
              }}
            >
              {/* Currency Selector Pill */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                  padding: 3,
                  borderRadius: 100,
                  borderWidth: 1,
                  borderColor: colors.cardBorder,
                  marginBottom: 12,
                }}
              >
                <Pressable
                  onPress={() => setCurrencyCode('INR')}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 100,
                    backgroundColor: currencyCode === 'INR' ? colors.goldAccent : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '800',
                      color: currencyCode === 'INR' ? '#080D1A' : colors.textMuted,
                    }}
                  >
                    {cms.inrPillLabel}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCurrencyCode('USD')}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 100,
                    backgroundColor: currencyCode === 'USD' ? colors.goldAccent : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: '800',
                      color: currencyCode === 'USD' ? '#080D1A' : colors.textMuted,
                    }}
                  >
                    {cms.usdPillLabel}
                  </Text>
                </Pressable>
              </View>

              <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>{cms.availableBalanceLabel}</Text>
              <Text testID="wallet.balance" style={{ marginTop: 8, color: colors.goldAccent, fontSize: 44, fontWeight: '800' }}>
                {formatPrice(balance)}
              </Text>
              <View style={{ marginTop: 16, alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' }}>
                <WalletStat value={totalAddedDisplay} label={cms.statLabels.totalAdded} colors={colors} />
                <View style={{ width: 1, height: 30, backgroundColor: colors.divider }} />
                <WalletStat value={totalSpentDisplay} label={cms.statLabels.totalSpent} colors={colors} />
                <View style={{ width: 1, height: 30, backgroundColor: colors.divider }} />
                <WalletStat value={`${currencySymbol}0`} label={cms.statLabels.bonusEarned} colors={colors} />
              </View>
            </LinearGradient>

            <Text style={{ marginTop: 22, color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>{cms.addMoneyHeading}</Text>
            <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
              {cell > 0 && rechargeOptions.map((o, idx) => {
                const sel = selectedIdx === idx;
                return (
                  <Pressable
                    key={o.amount}
                    testID={`wallet.amount.${o.value}`}
                    onPress={() => setSelectedIdx(idx)}
                    style={{
                      width: cell,
                      height: cell / 1.7,
                      borderRadius: 14,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: sel ? withAlpha(colors.goldAccent, colors.isLight ? 25 : 30) : colors.surface,
                      borderWidth: sel ? 2 : 1,
                      borderColor: sel ? colors.goldAccent : colors.cardBorder,
                    }}
                  >
                    <Text style={{ color: sel ? colors.goldAccent : colors.textPrimary, fontSize: 15, fontWeight: '700' }}>{o.amount}</Text>
                    {o.bonus ? <Text style={{ color: '#2D9E6B', fontSize: 10, fontWeight: '600', marginTop: 2 }}>{o.bonus}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            <ElevatedButton
              testID="wallet.addMoney"
              label={isProcessing ? cms.processingLabel : addMoneyLabel}
              onPress={() => setSheet(true)}
              radius={14}
              style={{ marginTop: 16 }}
            />

            <Text style={{ marginTop: 22, color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>{cms.paymentMethodsHeading}</Text>
            <View style={{ marginTop: 12, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.cardBorder }}>
              {(paymentMethodsList || []).map((pm, i) => (
                <Pressable key={`${i}-${pm.title}`} onPress={() => setSheet(true)}>
                  {i > 0 ? <View style={{ height: 1, marginLeft: 60, backgroundColor: colors.divider }} /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, minHeight: 64 }}>
                    <Text style={{ fontSize: 22 }}>{pm.emoji}</Text>
                    <View style={{ flex: 1, marginLeft: 16 }}>
                      <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>{pm.title}</Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>{pm.subtitle}</Text>
                    </View>
                    <AppIcon name="chevron_right_rounded" color={colors.textMuted} size={18} />
                  </View>
                </Pressable>
              ))}
            </View>

            {cms.couponCard.enabled !== false ? (
              <View style={{ marginTop: 20, padding: 16, borderRadius: 18, backgroundColor: withAlpha(colors.goldAccent, colors.isLight ? 20 : 15), borderWidth: 1, borderColor: colors.cardBorder, flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: 28 }}>{cms.couponCard.emoji}</Text>
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>{cms.couponCard.title}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>{cms.couponCard.subtitle}</Text>
                </View>
                <Pressable
                  testID="wallet.coupon.apply"
                  onPress={() =>
                    showSnackBar(
                      fillCmsTemplate(cms.couponCard.appliedToastTemplate, {
                        code: cms.couponCard.code,
                        bonus: formatPrice(Number(cms.couponCard.bonusInr) || 50),
                      }),
                      colors.surfaceVariant
                    )
                  }
                  style={{ paddingHorizontal: 12, paddingVertical: 8 }}
                >
                  <Text style={{ color: colors.goldAccent, fontWeight: '700', fontSize: 14 }}>{cms.couponCard.buttonLabel}</Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>,

          <ScrollView key="tx" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: Math.max(150, insets.bottom + 90) }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {[
                [cms.statLabels.totalAdded, totalAddedDisplay, '#2D9E6B'],
                [cms.statLabels.totalSpent, totalSpentDisplay, '#CF4444'],
              ].map(([l, v, c], idx) => (
                <View key={`${idx}-${l}`} style={{ flex: 1, padding: 16, borderRadius: 16, backgroundColor: withAlpha(c, colors.isLight ? 15 : 20), borderWidth: 1, borderColor: withAlpha(c, 60) }}>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>{l}</Text>
                  <Text style={{ marginTop: 4, color: c, fontSize: 19, fontWeight: '800' }}>{v}</Text>
                </View>
              ))}
            </View>
            <Text style={{ marginTop: 20, marginBottom: 12, color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>{cms.recentTransactionsHeading}</Text>
            {transactions.length === 0 ? (
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 20, backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.cardBorder }}>
                <Text style={{ fontSize: 32, marginBottom: 10 }}>📜</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>{cms.emptyTxTitle}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, textAlign: 'center' }}>
                  {isAuth ? cms.emptyTxAuthSubtitle : cms.emptyTxGuestSubtitle}
                </Text>
              </View>
            ) : (
              transactions.map((tItem, i) => {
                const credit = tItem.type === 'credit';
                const c = credit ? '#2D9E6B' : '#CF4444';
                const displayAmt = formatTransactionAmount(tItem.amount, tItem.type, currencyCode, currencySymbol);

                return (
                  <View
                    key={tItem.id || i}
                    style={{
                      marginBottom: 10,
                      padding: 14,
                      borderRadius: 16,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.cardBorder,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        backgroundColor: withAlpha(c, 20),
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 20 }}>{tItem.icon || (credit ? '💳' : '📞')}</Text>
                    </View>
                    <View style={{ flex: 1, marginHorizontal: 12 }}>
                      <Text
                        numberOfLines={2}
                        style={{
                          color: colors.textPrimary,
                          fontSize: 13.5,
                          fontWeight: '700',
                          lineHeight: 18,
                        }}
                      >
                        {tItem.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          color: colors.textMuted,
                          fontSize: 11,
                          marginTop: 2,
                        }}
                      >
                        {tItem.subtitle} • {tItem.date}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', marginLeft: 4 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          color: c,
                          fontSize: 15,
                          fontWeight: '800',
                          letterSpacing: 0.3,
                        }}
                      >
                        {displayAmt}
                      </Text>
                      <Text
                        style={{
                          color: credit ? '#2D9E6B' : colors.textMuted,
                          fontSize: 10,
                          fontWeight: '600',
                          marginTop: 2,
                        }}
                      >
                        {credit ? cms.creditedLabel : cms.debitedLabel}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>,
        ]}
      </TabPager>

      <BottomSheet visible={sheet} onClose={() => setSheet(false)} testID="wallet.paymentSheet">
        <View style={{ padding: 24, backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: colors.cardBorder }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <View>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {currencyCode === 'INR' ? cms.checkoutSheet.inrGatewayLabel : cms.checkoutSheet.usdGatewayLabel}
              </Text>
              <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '800' }}>
                {addMoneyLabel}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(57,181,74,0.15)', borderWidth: 1, borderColor: '#39B54A' }}>
              <Text style={{ color: '#39B54A', fontSize: 11, fontWeight: '700' }}>{cms.checkoutSheet.sslBadge}</Text>
            </View>
          </View>

          {(checkoutMethodsList || []).map((m, i) => (
            <Pressable
              key={`${i}-${m.method}`}
              testID={`wallet.paymentSheet.method.${i}`}
              onPress={() => handleRecharge(m.method)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderRadius: 14,
                backgroundColor: colors.surfaceVariant,
                borderWidth: 1,
                borderColor: colors.cardBorder,
                marginBottom: 10,
              }}
            >
              <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>{m.label}</Text>
              <AppIcon name="chevron_right_rounded" color={colors.goldAccent} size={18} />
            </Pressable>
          ))}
          <View style={{ height: Math.max(16, insets.bottom + 8) }} />
        </View>
      </BottomSheet>
    </View>
  );
}
