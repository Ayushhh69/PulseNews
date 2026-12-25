/**
 * OnboardingScreen - the first run: what the reader cares about, and which
 * edition they read. Everything here can be skipped and changed later in
 * Settings; the choices are stored on the device and nowhere else.
 */
import React from 'react';
import { View, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import {
  finishOnboarding,
  followTopic,
  selectFollowedTopics,
  unfollowTopic,
} from '../store/slices/preferencesSlice';
import { isFollowing, topicKey } from '../utils/personalization';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Rule from '../components/Rule';
import TopicAdder from '../components/TopicAdder';
import RegionSettings from '../components/settings/RegionSettings';
import { layout, space } from '../constants/colors';

/** Starting points, not a ranking: subjects people commonly follow */
export const STARTER_TOPICS = [
  'Technology',
  'Business',
  'Science',
  'Health',
  'Climate',
  'Politics',
  'Economy',
  'Football',
  'Film',
  'Space',
  'Travel',
  'Books',
] as const;

const OnboardingScreen: React.FC = () => {
  const { colors } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const topics = useAppSelector(selectFollowedTopics);
  const starterKeys = new Set(STARTER_TOPICS.map(topicKey));
  const own = topics.filter(topic => !starterKeys.has(topicKey(topic)));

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
            <AppText variant="title" accessibilityRole="text">
              Pulse News
            </AppText>
            <AppText variant="display" headingLevel={1} style={styles.title}>
              What do you want to read about?
            </AppText>
            <AppText color="textSecondary" style={styles.lead}>
              Choose a few subjects and the For you tab gathers them, with a
              short briefing each day. Your choices stay on this device; there
              is no account.
            </AppText>

            <View
              accessibilityRole="list"
              accessibilityLabel="Subjects to follow"
              style={styles.chips}
            >
              {STARTER_TOPICS.map(topic => {
                const following = isFollowing(topics, topic);
                return (
                  <Button
                    key={topic}
                    variant="ghost"
                    selected={following}
                    label={topic}
                    accessibilityLabel={
                      following ? `Following ${topic}` : `Follow ${topic}`
                    }
                    onPress={() =>
                      dispatch(
                        following ? unfollowTopic(topic) : followTopic(topic),
                      )
                    }
                  />
                );
              })}
              {own.map(topic => (
                <Button
                  key={topic}
                  variant="ghost"
                  selected
                  label={topic}
                  accessibilityLabel={`Following ${topic}`}
                  onPress={() => dispatch(unfollowTopic(topic))}
                />
              ))}
            </View>

            <AppText variant="heading" headingLevel={2} style={styles.own}>
              Or name your own
            </AppText>
            <TopicAdder />

            <View style={styles.region}>
              <Rule />
              <RegionSettings />
              <Rule />
            </View>

            <View style={styles.actions}>
              <Button
                variant="primary"
                label={
                  topics.length > 0
                    ? `Start reading with ${topics.length} ${
                        topics.length === 1 ? 'topic' : 'topics'
                      }`
                    : 'Start reading'
                }
                style={styles.start}
                onPress={() => dispatch(finishOnboarding())}
              />
              {topics.length === 0 ? (
                <AppText variant="meta" color="textSecondary">
                  You can follow topics later from any article or in Settings.
                </AppText>
              ) : null}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: space.xl, paddingBottom: space.xl },
  column: { maxWidth: layout.measure, width: '100%' },
  title: { marginTop: space.xl },
  lead: { marginTop: space.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    marginTop: space.lg,
  },
  own: { marginTop: space.lg, marginBottom: space.xs },
  region: { marginTop: space.lg },
  actions: { marginTop: space.lg, gap: space.sm },
  start: { alignSelf: 'flex-start', paddingHorizontal: space.lg },
});

export default OnboardingScreen;
