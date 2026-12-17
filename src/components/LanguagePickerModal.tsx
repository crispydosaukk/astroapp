import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { PortalOverlay } from '@/components/overlays';
import { Text } from '@/components/Text';
import { AppLanguage, useLanguageStore } from '@/theme/languageStore';
import { useThemeColors } from '@/theme/themeStore';

export const APP_LANGUAGE_OPTIONS: { name: AppLanguage; native: string; flag: string }[] = [
  { name: 'Telugu', native: 'తెలుగు', flag: '🇮🇳' },
  { name: 'Hindi', native: 'हिन्दी', flag: '🇮🇳' },
  { name: 'English', native: 'English', flag: '🌐' },
  { name: 'Tamil', native: 'தமிழ்', flag: '🇮🇳' },
  { name: 'Kannada', native: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { name: 'Malayalam', native: 'മലയാളം', flag: '🇮🇳' },
];

export function LanguagePickerModal({
  visible,
  onClose,
  title = 'Choose Language',
  subtitle = 'All screens, Birth Kundli details, and consultation tools adapt instantly to your selected language.',
  darkSurface = false,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  darkSurface?: boolean;
}) {
  const colors = useThemeColors();
  const selectedLanguage = useLanguageStore((s) => s.selectedLanguage);
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  const cardBg = darkSurface ? '#0D1527' : colors.surface;
  const variantBg = darkSurface ? 'rgba(255, 255, 255, 0.06)' : colors.surfaceVariant;
  const borderCol = darkSurface ? 'rgba(201, 168, 76, 0.32)' : colors.cardBorder;
  const primaryText = darkSurface ? '#FFFFFF' : colors.textPrimary;
  const mutedText = darkSurface ? '#94A3B8' : colors.textMuted;
  const goldCol = darkSurface ? '#FFD700' : colors.goldAccent;

  return (
    <PortalOverlay visible={visible} onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 20,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss language selector"
          onPress={onClose}
          style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.72)' }]}
        />
        <View
          style={{
            width: '100%',
            maxWidth: 360,
            maxHeight: '85%',
            borderRadius: 22,
            backgroundColor: cardBg,
            borderWidth: 1.5,
            borderColor: '#C9952B',
            padding: 20,
            elevation: 16,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, marginRight: 10 }}>
              <AppIcon name="translate" size={20} color={goldCol} style={{ marginRight: 8, flexShrink: 0 }} />
              <Text
                numberOfLines={2}
                style={{ color: primaryText, fontSize: 16, lineHeight: 21, fontWeight: '800', flexShrink: 1 }}
              >
                {title}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close language selector"
              onPress={onClose}
              hitSlop={12}
              style={({ pressed }) => ({
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: variantBg,
                borderWidth: 1,
                borderColor: borderCol,
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <AppIcon name="close_rounded" size={18} color={primaryText} />
            </Pressable>
          </View>

          <Text style={{ color: mutedText, fontSize: 12, lineHeight: 17, marginBottom: 14 }}>
            {subtitle}
          </Text>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {APP_LANGUAGE_OPTIONS.map((lang) => {
              const isSelected = selectedLanguage === lang.name;
              return (
                <Pressable
                  key={lang.name}
                  onPress={() => {
                    onClose();
                    setLanguage(lang.name);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    borderRadius: 14,
                    backgroundColor: isSelected ? 'rgba(201, 149, 43, 0.16)' : variantBg,
                    borderWidth: 1.2,
                    borderColor: isSelected ? '#C9952B' : borderCol,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ fontSize: 17 }}>{lang.flag}</Text>
                    <View>
                      <Text style={{ color: primaryText, fontSize: 14, fontWeight: '800' }}>{lang.native}</Text>
                      <Text style={{ color: mutedText, fontSize: 11 }}>{lang.name}</Text>
                    </View>
                  </View>
                  {isSelected ? (
                    <AppIcon name="check_circle" size={20} color={goldCol} />
                  ) : (
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 1.2,
                        borderColor: borderCol,
                      }}
                    />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </PortalOverlay>
  );
}
