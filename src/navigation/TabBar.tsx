/**
 * TabBar - the app's three destinations as a typeset row.
 *
 * On a phone it is the bottom bar under an ink rule. From the wide
 * breakpoint it moves to the top and shares a line with the masthead, over
 * the double rule. The routes, their order and the tab press events are the
 * navigator's own; this component only draws them.
 */
import React from 'react';
import { View, Pressable, StyleSheet, Platform } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useLinkBuilder } from '@react-navigation/native';
import AppText from '../components/AppText';
import { layout, radius, rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import Rule from '../components/Rule';
import { TAB_PATHS } from './linking';

interface WebPressState {
  pressed: boolean;
  hovered?: boolean;
}

const TabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  const { colors } = useTheme();
  const { isWide, gutter } = useLayout();
  const { buildHref } = useLinkBuilder();

  // Settings is a destination but not a primary one: it is left out of the
  // row and offered as a link (here on a wide screen, in each tab's header
  // on a phone).
  const settingsIndex = state.routes.findIndex(r => r.name === 'SettingsTab');
  const settingsRoute = settingsIndex >= 0 ? state.routes[settingsIndex] : null;
  const onSettings = state.index === settingsIndex;

  const tabs = state.routes.map((route, index) => {
    if (route.name === 'SettingsTab') {
      return null;
    }
    const { options } = descriptors[route.key];
    const label =
      typeof options.tabBarLabel === 'string'
        ? options.tabBarLabel
        : options.title ?? route.name;
    const isFocused = state.index === index;
    const badge = options.tabBarBadge;

    const onPress = (event?: { preventDefault?: () => void }) => {
      // On the web the tab is a real link; keep the navigation in the app.
      event?.preventDefault?.();
      const tabPress = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !tabPress.defaultPrevented) {
        navigation.navigate(route.name, route.params);
      }
    };

    const onLongPress = () => {
      navigation.emit({ type: 'tabLongPress', target: route.key });
    };

    const webLink =
      Platform.OS === 'web'
        ? { href: TAB_PATHS[route.name] ?? buildHref(route.name, route.params) }
        : null;

    return (
      <Pressable
        key={route.key}
        {...webLink}
        accessibilityRole={Platform.OS === 'web' ? 'link' : 'tab'}
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
        testID={options.tabBarButtonTestID}
        onPress={onPress}
        onLongPress={onLongPress}
        style={pressState => [
          styles.tab,
          isWide ? styles.tabWide : styles.tabNarrow,
          isWide
            ? {
                borderBottomWidth: 2,
                borderBottomColor: isFocused ? colors.primary : colors.tabBar,
              }
            : {
                borderTopWidth: 2,
                borderTopColor: isFocused ? colors.primary : colors.tabBar,
              },
          {
            backgroundColor:
              (pressState as WebPressState).hovered || pressState.pressed
                ? colors.surfaceElevated
                : colors.tabBar,
          },
        ]}
      >
        <AppText
          variant="label"
          color={isFocused ? 'text' : 'textTertiary'}
          numberOfLines={1}
        >
          {label}
        </AppText>
        {badge !== undefined && badge !== null && (
          <View
            style={[styles.badge, { backgroundColor: colors.primaryLight }]}
          >
            <AppText variant="label" style={styles.badgeText}>
              {badge}
            </AppText>
          </View>
        )}
      </Pressable>
    );
  });

  if (isWide) {
    return (
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.tabBar,
            paddingTop: insets.top,
          },
        ]}
      >
        <View style={[styles.wideInner, { paddingHorizontal: gutter }]}>
          <AppText variant="display" headingLevel={1} numberOfLines={1}>
            Pulse News
          </AppText>
          <View accessibilityRole="tablist" style={styles.wideTabs}>
            {tabs}
          </View>
          {settingsRoute ? (
            <Pressable
              {...(Platform.OS === 'web'
                ? { href: TAB_PATHS.SettingsTab }
                : null)}
              accessibilityRole="link"
              accessibilityState={{ selected: onSettings }}
              onPress={(event?: { preventDefault?: () => void }) => {
                event?.preventDefault?.();
                navigation.navigate(settingsRoute.name, settingsRoute.params);
              }}
              style={pressState => [
                styles.tab,
                styles.tabWide,
                styles.settingsLink,
                {
                  borderBottomWidth: 2,
                  borderBottomColor: onSettings
                    ? colors.primary
                    : colors.tabBar,
                  backgroundColor:
                    (pressState as WebPressState).hovered || pressState.pressed
                      ? colors.surfaceElevated
                      : colors.tabBar,
                },
              ]}
            >
              <AppText
                variant="label"
                color={onSettings ? 'text' : 'textTertiary'}
              >
                Settings
              </AppText>
            </Pressable>
          ) : null}
        </View>
        <Rule />
      </View>
    );
  }

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        styles.narrowBar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {tabs}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {},
  narrowBar: {
    flexDirection: 'row',
    borderTopWidth: rule.hair,
  },
  wideInner: {
    width: '100%',
    maxWidth: layout.container,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 72,
  },
  wideTabs: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    gap: space.xs,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    minHeight: layout.control,
  },
  tabNarrow: {
    flex: 1,
    height: 56,
  },
  tabWide: {
    paddingHorizontal: space.md,
  },
  settingsLink: {
    // The word, not its padding, meets the column edge.
    marginRight: -space.md,
  },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: space.xxs,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontVariant: ['tabular-nums'],
    lineHeight: 18,
  },
});

export default TabBar;
