/**
 * SettingsPageScreen - one group of settings, a level under Settings.
 */
import React from 'react';
import { View, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import ScreenHeader from '../components/ScreenHeader';
import Rule from '../components/Rule';
import RegionSettings from '../components/settings/RegionSettings';
import PersonalSettings from '../components/settings/PersonalSettings';
import KeywordSettings from '../components/settings/KeywordSettings';
import SummarySettings from '../components/settings/SummarySettings';
import OfflineSettings from '../components/settings/OfflineSettings';
import NotificationSettings from '../components/settings/NotificationSettings';
import BriefingSettings from '../components/settings/BriefingSettings';
import ReadingSettings from '../components/settings/ReadingSettings';
import DataSettings from '../components/settings/DataSettings';
import { PrivacyPage, SourcesPage } from '../components/settings/InfoPages';
import { layout, space } from '../constants/colors';
import type { SettingsPageProps, SettingsPageId } from '../navigation/types';

export const SETTINGS_PAGES: Record<SettingsPageId, string> = {
  topics: 'Topics and filters',
  region: 'Region and language',
  briefing: 'Briefing and notifications',
  reading: 'Reading',
  data: 'Your data',
  privacy: 'Privacy',
  sources: 'About the sources',
};

const PAGE_BODY: Record<SettingsPageId, React.ReactNode> = {
  topics: (
    <>
      <PersonalSettings />
      <Rule />
      <KeywordSettings />
    </>
  ),
  region: <RegionSettings />,
  briefing: (
    <>
      <BriefingSettings />
      <Rule />
      <NotificationSettings />
    </>
  ),
  reading: (
    <>
      <ReadingSettings />
      <Rule />
      <OfflineSettings />
      <Rule />
      <SummarySettings />
    </>
  ),
  data: <DataSettings />,
  privacy: <PrivacyPage />,
  sources: <SourcesPage />,
};

const SettingsPageScreen: React.FC<SettingsPageProps> = ({
  route,
  navigation,
}) => {
  const { colors } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const page: SettingsPageId =
    route.params.page in SETTINGS_PAGES ? route.params.page : 'privacy';

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <StatusBar
        barStyle={colors.statusBar}
        backgroundColor={colors.background}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[container, styles.content]}>
          <View style={styles.column}>
            <ScreenHeader
              title={SETTINGS_PAGES[page]}
              onBack={() => navigation.goBack()}
              backLabel="Back to Settings"
            />
            {PAGE_BODY[page]}
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: space.xl },
  column: { maxWidth: layout.measure, width: '100%' },
});

export default SettingsPageScreen;
