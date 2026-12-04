/**
 * Material AppBar / SliverAppBar(pinned) equivalent used by most push screens.
 * Dynamically resolves theme colors for high contrast on Dark Cosmic & Light Vedic.
 */
import React from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/theme/themeStore';
import { AppIcon } from './AppIcon';
import { Text } from './Text';

export type AppBarAction = { icon: string; onPress: () => void; testID: string; color?: string; size?: number };

export function IconButton({ icon, onPress, testID, color, size = 24 }: AppBarAction) {
  const theme = useThemeColors();
  const iconColor = color ?? theme.textPrimary;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      hitSlop={4}
      android_ripple={{ color: 'rgba(255,255,255,0.12)', borderless: true, radius: 24 }}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
    >
      <AppIcon name={icon} color={iconColor} size={size} />
    </Pressable>
  );
}

export function AppBar({
  title, titleNode, onBack, backIcon = 'arrow_back_ios_new_rounded', backColor, backSize = 20,
  actions, backgroundColor, safeTop = true, style, testIDPrefix = 'appBar', titleSize = 18,
  centerTitle = false, bottom, leading, showDivider = true,
}: {
  title?: string; titleNode?: React.ReactNode; onBack?: () => void; backIcon?: string; backColor?: string; backSize?: number;
  actions?: Array<AppBarAction | React.ReactElement>; backgroundColor?: string; safeTop?: boolean; style?: StyleProp<ViewStyle>;
  testIDPrefix?: string; titleSize?: number; centerTitle?: boolean; bottom?: React.ReactNode; leading?: React.ReactNode;
  showDivider?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const bg = !backgroundColor || backgroundColor === theme.background ? theme.surface : backgroundColor;
  const tc = backColor ?? theme.textPrimary;

  return (
    <View
      style={[
        {
          backgroundColor: bg,
          paddingTop: safeTop ? insets.top : 0,
          zIndex: 20,
          borderBottomWidth: showDivider ? 1 : 0,
          borderBottomColor: theme.cardBorder,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: theme.isLight ? 0.05 : 0.2,
          shadowRadius: 6,
          elevation: 3,
        },
        style,
      ]}
    >
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        {leading ? (
          <View style={{ width: 56, height: 56 }}>{leading}</View>
        ) : onBack ? (
          <View style={{ width: 56, alignItems: 'center' }}>
            <IconButton testID={`${testIDPrefix}.back`} icon={backIcon} onPress={onBack} color={tc} size={backSize} />
          </View>
        ) : (
          <View style={{ width: 16 }} />
        )}
        <View style={{ flex: 1, alignItems: centerTitle ? 'center' : 'flex-start', paddingRight: actions?.length ? 0 : 16 }}>
          {titleNode ?? (
            <Text numberOfLines={1} style={{ color: tc, fontSize: titleSize, fontWeight: '700' }}>
              {title}
            </Text>
          )}
        </View>
        {actions?.map((a, i) =>
          React.isValidElement(a) ? <React.Fragment key={i}>{a}</React.Fragment> : <IconButton key={i} {...(a as AppBarAction)} />,
        )}
        {actions?.length ? <View style={{ width: 4 }} /> : null}
      </View>
      {bottom}
    </View>
  );
}

/** Boxed back button used as SliverAppBar.leading in many screens. */
export function BoxBackButton({ onPress, testID, iconSize = 16 }: { onPress: () => void; testID: string; iconSize?: number }) {
  const theme = useThemeColors();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={{
        flex: 1,
        margin: 8,
        borderRadius: 12,
        backgroundColor: theme.surfaceVariant,
        borderWidth: 1,
        borderColor: theme.cardBorder,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppIcon name="arrow_back_ios_new_rounded" color={theme.textPrimary} size={iconSize} />
    </Pressable>
  );
}
