/**
 * SettingsScreen - appearance and text size at hand, and everything else
 * one level down, each row saying what is set there now.
 */
import React from 'react';
import { View, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import {
  setDarkMode,
  setTextSize,
  selectCountry,
  selectLanguage,
  selectTextSize,
  type DarkModeOption,
  type TextSizeOption,
} from '../store/slices/settingsSlice';
import {
  selectBriefingTime,
  selectFollowedTopics,
  selectMutedKeywords,
  selectMutedSources,
} from '../store/slices/preferencesSlice';
import { countryLabel, languageLabel } from '../constants/regions';
import AppText from '../components/AppText';
import Rule from '../components/Rule';
import Segmented from '../components/Segmented';
import NavRow from '../components/NavRow';
import ScreenHeader from '../components/ScreenHeader';
import SettingsSection from '../components/settings/SettingsSection';
import { SETTINGS_PAGES } from './SettingsPageScreen';
import { layout, space } from '../constants/colors';
import type { SettingsScreenProps, SettingsPageId } from '../navigation/types';

const APPEARANCE_OPTIONS: { value: DarkModeOption; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const TEXT_SIZE_OPTIONS: { value: TextSizeOption; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
  { value: 'larger', label: 'Larger' },
];

const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const SettingsScreen: React.FC<SettingsScreenProps> = ({ navigation }) => {
  const { colors, isDark } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();

  const darkMode = useAppSelector(state => state.settings.darkMode);
  const textSize = useAppSelector(selectTextSize);
  const country = useAppSelector(selectCountry);
  const language = useAppSelector(selectLanguage);
  const topics = useAppSelector(selectFollowedTopics);
  const mutedSources = useAppSelector(selectMutedSources);
  const mutedKeywords = useAppSelector(selectMutedKeywords);
  const briefingTime = useAppSelector(selectBriefingTime);
  const muted = mutedSources.length + mutedKeywords.length;

  const details: Partial<Record<SettingsPageId, string>> = {
    topics: `${plural(topics.length, 'topic')}${
      muted > 0 ? `, ${muted} muted` : ''
    }`,
    region: `${countryLabel(country)}, ${languageLabel(language)}`,
    briefing: `From ${briefingTime}`,
  };

  const order: SettingsPageId[] = [
    'topics',
    'region',
    'briefing',
    'reading',
    'data',
    'privacy',
    'sources',
  ];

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
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={[container, styles.content]}>
          <View style={styles.column}>
            <ScreenHeader title="Settings" />

            <SettingsSection
              title="Appearance"
              help={
                darkMode === 'system'
                  ? `Follows this device, which is set to ${
                      isDark ? 'dark' : 'light'
                    }.`
                  : `Always ${darkMode}, whatever this device is set to.`
              }
            >
              <Segmented<DarkModeOption>
                label="Appearance"
                value={darkMode}
                onChange={value => dispatch(setDarkMode(value))}
                options={APPEARANCE_OPTIONS}
              />
            </SettingsSection>

            <Rule />
            <SettingsSection
              title="Text size"
              help="Sets headlines, summaries and article text. Menus and buttons keep their size."
            >
              <Segmented<TextSizeOption>
                label="Text size"
                value={textSize}
                onChange={value => dispatch(setTextSize(value))}
                options={TEXT_SIZE_OPTIONS}
              />
              <AppText variant="reading" style={styles.sample}>
                Article text is set at this size.
              </AppText>
            </SettingsSection>

            <Rule />
            <View accessibilityRole="list" style={styles.rows}>
              {order.map(page => (
                <NavRow
                  key={page}
                  label={SETTINGS_PAGES[page]}
                  detail={details[page]}
                  onPress={() => navigation.navigate('SettingsPage', { page })}
                />
              ))}
            </View>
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
  sample: { marginTop: space.md },
  rows: { marginTop: space.xs },
});

export default SettingsScreen;
