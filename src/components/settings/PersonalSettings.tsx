/**
 * PersonalSettings - the two lists that shape what the reader sees: the
 * topics they follow (the For you feed) and the publishers they have muted
 * (hidden from the feed, search and story clusters).
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectFollowedTopics,
  selectMutedSources,
  unfollowTopic,
  unmuteSource,
} from '../../store/slices/preferencesSlice';
import { space } from '../../constants/colors';
import AppText from '../AppText';
import Rule from '../Rule';
import TopicAdder from '../TopicAdder';
import RemovableList from './RemovableList';
import SettingsSection from './SettingsSection';

const PersonalSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const topics = useAppSelector(selectFollowedTopics);
  const muted = useAppSelector(selectMutedSources);

  return (
    <>
      <SettingsSection
        title="Topics you follow"
        help="The For you tab shows articles matching any of these. You can also follow a topic from an article."
      >
        <TopicAdder />
        {topics.length > 0 ? (
          <View style={styles.list}>
            <RemovableList
              items={topics}
              actionLabel="Unfollow"
              actionAccessibilityLabel={topic => `Unfollow ${topic}`}
              onRemove={topic => dispatch(unfollowTopic(topic))}
            />
          </View>
        ) : (
          <AppText variant="meta" color="textTertiary" style={styles.list}>
            You follow no topics yet.
          </AppText>
        )}
      </SettingsSection>

      <Rule />
      <SettingsSection
        title="Muted sources"
        help="Articles from these publishers are hidden from the feed, For you, search and the sources of a story. Mute a publisher from one of its articles."
      >
        {muted.length > 0 ? (
          <RemovableList
            items={muted}
            actionLabel="Unmute"
            actionAccessibilityLabel={source => `Unmute ${source}`}
            onRemove={source => dispatch(unmuteSource(source))}
          />
        ) : (
          <AppText variant="meta" color="textTertiary">
            No publishers are muted.
          </AppText>
        )}
      </SettingsSection>
    </>
  );
};

const styles = StyleSheet.create({
  list: {
    marginTop: space.md,
  },
});

export default PersonalSettings;
