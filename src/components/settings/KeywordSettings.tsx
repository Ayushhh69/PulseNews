/**
 * KeywordSettings - words and phrases the reader does not want to see.
 */
import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  MAX_MUTED_KEYWORDS,
  muteKeyword,
  selectMutedKeywords,
  unmuteKeyword,
} from '../../store/slices/preferencesSlice';
import {
  MAX_TOPIC_LENGTH,
  isValidTopic,
  normalizeTopic,
  topicKey,
} from '../../utils/personalization';
import { space } from '../../constants/colors';
import AppText from '../AppText';
import InlineField from '../InlineField';
import RemovableList from './RemovableList';
import SettingsSection from './SettingsSection';

const KeywordSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const keywords = useAppSelector(selectMutedKeywords);
  const full = keywords.length >= MAX_MUTED_KEYWORDS;

  const handleAdd = useCallback(
    (text: string): string | void => {
      const keyword = normalizeTopic(text);
      if (!isValidTopic(keyword)) {
        return 'Type at least two characters.';
      }
      if (keywords.some(k => topicKey(k) === topicKey(keyword))) {
        return `${keyword} is already muted.`;
      }
      dispatch(muteKeyword(keyword));
    },
    [dispatch, keywords],
  );

  return (
    <SettingsSection
      title="Muted keywords"
      help="An article is hidden when its headline or description holds one of these as a whole word or phrase. Muting “war” leaves “award” alone."
    >
      <InlineField
        label="Word or phrase to mute"
        placeholder="A word or phrase"
        actionLabel="Mute"
        maxLength={MAX_TOPIC_LENGTH}
        disabled={full}
        onSubmit={handleAdd}
      />
      {full ? (
        <AppText variant="meta" color="textSecondary" style={styles.list}>
          {`${MAX_MUTED_KEYWORDS} keywords are muted, the most the app holds. Remove one to add another.`}
        </AppText>
      ) : null}
      {keywords.length > 0 ? (
        <View style={styles.list}>
          <RemovableList
            items={keywords}
            actionLabel="Unmute"
            actionAccessibilityLabel={keyword => `Unmute ${keyword}`}
            onRemove={keyword => dispatch(unmuteKeyword(keyword))}
          />
        </View>
      ) : (
        <AppText variant="meta" color="textTertiary" style={styles.list}>
          No keywords are muted.
        </AppText>
      )}
    </SettingsSection>
  );
};

const styles = StyleSheet.create({
  list: {
    marginTop: space.md,
  },
});

export default KeywordSettings;
