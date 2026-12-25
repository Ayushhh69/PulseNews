/**
 * AppNavigator - Root navigator with bottom tabs.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  type Theme,
} from '@react-navigation/native';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeStack from './HomeStack';
import ForYouStack from './ForYouStack';
import SearchStack from './SearchStack';
import BookmarksStack from './BookmarksStack';
import SettingsStack from './SettingsStack';
import OnboardingScreen from '../screens/OnboardingScreen';
import OfflineBar from '../components/OfflineBar';
import { selectOnboarded } from '../store/slices/preferencesSlice';
import TabBar from './TabBar';
import ListenBar from '../components/ListenBar';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppSelector } from '../hooks/useAppSelector';
import { useExternalOpens } from '../hooks/useExternalOpens';
import { useWebShortcuts } from '../hooks/useWebShortcuts';
import { flushPendingArticle, navigationRef } from './navigationRef';
import type { TabParamList } from './types';
import { openedAtInnerAddress, webLinking } from './linking';

const Tab = createBottomTabNavigator<TabParamList>();

/** The browser tab's title for each screen */
const TITLES: Record<string, string> = {
  HomeFeed: 'Today',
  Briefing: 'Briefing',
  ForYouFeed: 'For you',
  SearchMain: 'Search',
  BookmarksList: 'Saved',
  Collection: 'List',
  SettingsHome: 'Settings',
  SettingsPage: 'Settings',
  ArticleDetail: 'Article',
  StorySources: 'Sources',
};

/**
 * The tab bar with the Listen controls next to it: above the bar on a
 * phone, under the masthead when the bar is at the top.
 */
const TabBarWithListen: React.FC<BottomTabBarProps> = props => {
  const { isWide } = useLayout();
  return isWide ? (
    <>
      <TabBar {...props} />
      <OfflineBar />
      <ListenBar />
    </>
  ) : (
    <>
      <OfflineBar />
      <ListenBar />
      <TabBar {...props} />
    </>
  );
};

const renderTabBar = (props: BottomTabBarProps) => (
  <TabBarWithListen {...props} />
);

const AppNavigator: React.FC = () => {
  const { colors, isDark } = useTheme();
  const { isWide } = useLayout();
  const onboarded = useAppSelector(selectOnboarded);
  const [cameForAPage] = useState(
    () => Platform.OS === 'web' && openedAtInnerAddress(),
  );

  // Widget links, notification taps, and the web's check for topic news
  useExternalOpens();
  useWebShortcuts();

  const navigationTheme = useMemo<Theme>(
    () => ({
      ...DefaultTheme,
      dark: isDark,
      colors: {
        ...DefaultTheme.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.primary,
      },
    }),
    [colors, isDark],
  );

  // The web shell (index.html) paints the page ground and the focus ring
  // from the same tokens; tell it which mode the app resolved.
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }
    const doc = (
      globalThis as {
        document?: {
          documentElement?: { setAttribute(name: string, value: string): void };
        };
      }
    ).document;
    doc?.documentElement?.setAttribute('data-mode', isDark ? 'dark' : 'light');
  }, [isDark]);

  // A new reader is asked what they care about before the tabs appear.
  // Someone who followed a link to a particular page (the privacy page,
  // say) is taken to it instead.
  if (!onboarded && !cameForAPage) {
    return (
      <SafeAreaProvider>
        <OnboardingScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={Platform.OS === 'web' ? webLinking : undefined}
      documentTitle={{
        formatter: (_options, route) =>
          `${TITLES[route?.name ?? ''] ?? 'Today'} · PulseNews`,
      }}
      onReady={flushPendingArticle}
      theme={navigationTheme}
    >
      <Tab.Navigator
        tabBar={renderTabBar}
        screenOptions={{
          headerShown: false,
          tabBarPosition: isWide ? 'top' : 'bottom',
        }}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeStack}
          options={{ tabBarLabel: 'Today' }}
        />
        <Tab.Screen
          name="ForYouTab"
          component={ForYouStack}
          options={{ tabBarLabel: 'For you' }}
        />
        <Tab.Screen
          name="SearchTab"
          component={SearchStack}
          options={{ tabBarLabel: 'Search' }}
        />
        <Tab.Screen
          name="BookmarksTab"
          component={BookmarksStack}
          options={{ tabBarLabel: 'Saved' }}
        />
        <Tab.Screen
          name="SettingsTab"
          component={SettingsStack}
          options={{ tabBarLabel: 'Settings' }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
};

export default AppNavigator;
