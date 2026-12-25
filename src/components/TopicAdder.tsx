/**
 * TopicAdder - a field and a button for following a new topic or keyword.
 */
import React, { useCallback, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import {
  followTopic,
  selectFollowedTopics,
} from '../store/slices/preferencesSlice';
import {
  MAX_TOPICS,
  MAX_TOPIC_LENGTH,
  isFollowing,
  isValidTopic,
  normalizeTopic,
} from '../utils/personalization';
import { fonts, layout, radius, rule, space, type } from '../constants/colors';
import AppText from './AppText';
import Button from './Button';

const TopicAdder: React.FC = () => {
  const { colors } = useTheme();
  const dispatch = useAppDispatch();
  const topics = useAppSelector(selectFollowedTopics);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const full = topics.length >= MAX_TOPICS;

  const handleAdd = useCallback(() => {
    const topic = normalizeTopic(text);
    if (!isValidTopic(topic)) {
      setNote('Type at least two characters.');
      return;
    }
    if (isFollowing(topics, topic)) {
      setNote(`You already follow ${topic}.`);
      return;
    }
    dispatch(followTopic(topic));
    setText('');
    setNote(null);
  }, [dispatch, text, topics]);

  return (
    <View>
      <View style={styles.row}>
        <View
          style={[
            styles.field,
            {
              backgroundColor: colors.searchBackground,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <TextInput
            style={[styles.input, { color: colors.text }]}
            value={text}
            onChangeText={value => {
              setText(value);
              setNote(null);
            }}
            onSubmitEditing={handleAdd}
            editable={!full}
            maxLength={MAX_TOPIC_LENGTH}
            placeholder="A topic or keyword, e.g. climate"
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.primary}
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Topic or keyword to follow"
          />
        </View>
        <Button
          variant="ghost"
          label="Follow"
          accessibilityLabel="Follow this topic"
          disabled={full || text.trim() === ''}
          onPress={handleAdd}
        />
      </View>
      {(note || full) && (
        <AppText
          variant="meta"
          color="textSecondary"
          accessibilityLiveRegion="polite"
          style={styles.note}
        >
          {full
            ? `You follow ${MAX_TOPICS} topics, the most the feed can hold. Remove one to add another.`
            : note}
        </AppText>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  field: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.card,
    borderWidth: rule.hair,
    minHeight: layout.control,
    justifyContent: 'center',
  },
  input: {
    alignSelf: 'stretch',
    flexGrow: 1,
    fontFamily: fonts.body,
    fontSize: type.md,
    paddingVertical: 0,
    paddingHorizontal: space.sm,
  },
  note: {
    marginTop: space.xs,
  },
});

export default TopicAdder;
