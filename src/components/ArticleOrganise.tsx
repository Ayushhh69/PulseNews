/**
 * ArticleOrganise - a saved article's place in the reader's own filing:
 * which lists it is on, and a note. Shown on the article page.
 *
 * Adding an article to a list saves it first, so a list never points at an
 * article the device does not hold.
 */
import React, { useCallback, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { addBookmark } from '../store/slices/bookmarksSlice';
import {
  MAX_LISTS,
  MAX_LIST_NAME,
  MAX_NOTE_LENGTH,
  addToList,
  createList,
  normalizeListName,
  removeFromList,
  selectLists,
  selectNote,
  setNote,
} from '../store/slices/collectionsSlice';
import { fonts, radius, rule, space, type } from '../constants/colors';
import type { Article } from '../types/article';
import AppText from './AppText';
import Button from './Button';
import InlineField from './InlineField';

interface ArticleOrganiseProps {
  article: Article;
  isSaved: boolean;
}

const ArticleOrganise: React.FC<ArticleOrganiseProps> = ({
  article,
  isSaved,
}) => {
  const { colors, textScale } = useTheme();
  const dispatch = useAppDispatch();
  const lists = useAppSelector(selectLists);
  const note = useAppSelector(state => selectNote(state, article.id));
  const [open, setOpen] = useState(false);

  const onLists = isSaved
    ? lists.filter(l => l.articleIds.includes(article.id))
    : [];

  const toggle = useCallback(
    (listId: string, on: boolean) => {
      if (on) {
        dispatch(removeFromList({ listId, articleId: article.id }));
        return;
      }
      if (!isSaved) {
        dispatch(addBookmark(article));
      }
      dispatch(addToList({ listId, articleId: article.id }));
    },
    [dispatch, article, isSaved],
  );

  const handleCreate = useCallback(
    (text: string): string | void => {
      const name = normalizeListName(text);
      if (lists.some(l => l.name.toLowerCase() === name.toLowerCase())) {
        return `There is already a list called ${name}.`;
      }
      const action = createList(name);
      dispatch(action);
      if (!isSaved) {
        dispatch(addBookmark(article));
      }
      dispatch(addToList({ listId: action.payload.id, articleId: article.id }));
    },
    [dispatch, lists, article, isSaved],
  );

  return (
    <View style={styles.container}>
      <View style={styles.headRow}>
        <AppText variant="meta" color="textSecondary" style={styles.summary}>
          {onLists.length > 0
            ? `On ${onLists.length === 1 ? 'the list' : 'the lists'} ${onLists
                .map(l => l.name)
                .join(', ')}.`
            : 'Not on a list.'}
        </AppText>
        <Button
          variant="quiet"
          label={open ? 'Done' : 'Add to list'}
          accessibilityLabel={
            open ? 'Close the lists' : 'Add this article to a list'
          }
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(value => !value)}
        />
      </View>

      {open ? (
        <View style={styles.panel}>
          {lists.length > 0 ? (
            <View style={styles.chips}>
              {lists.map(list => {
                const on = isSaved && list.articleIds.includes(article.id);
                return (
                  <Button
                    key={list.id}
                    variant="ghost"
                    selected={on}
                    label={list.name}
                    accessibilityLabel={
                      on
                        ? `Take this article off the list ${list.name}`
                        : `Add this article to the list ${list.name}`
                    }
                    onPress={() => toggle(list.id, on)}
                  />
                );
              })}
            </View>
          ) : null}
          <InlineField
            label="Name of a new list"
            placeholder="New list"
            actionLabel="Create and add"
            maxLength={MAX_LIST_NAME}
            disabled={lists.length >= MAX_LISTS}
            onSubmit={handleCreate}
          />
          {!isSaved ? (
            <AppText variant="meta" color="textTertiary">
              Adding to a list also saves the article.
            </AppText>
          ) : null}
        </View>
      ) : null}

      {isSaved ? (
        <View style={styles.noteBlock}>
          <AppText variant="label" nativeID={`note-label-${article.id}`}>
            Your note
          </AppText>
          <TextInput
            style={[
              styles.noteInput,
              {
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.searchBackground,
                fontSize: Math.round(type.md * textScale),
                lineHeight: Math.round(24 * textScale),
              },
            ]}
            value={note}
            onChangeText={text =>
              dispatch(setNote({ articleId: article.id, text }))
            }
            multiline
            maxLength={MAX_NOTE_LENGTH}
            placeholder="Why you kept this, or what to do with it. Stays on this device."
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.primary}
            accessibilityLabel="Your note on this article"
          />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: space.sm },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  summary: { flex: 1, minWidth: 0 },
  panel: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  noteBlock: { gap: space.xs },
  noteInput: {
    minHeight: 88,
    borderWidth: rule.hair,
    borderRadius: radius.card,
    padding: space.sm,
    fontFamily: fonts.body,
    textAlignVertical: 'top',
  },
});

export default ArticleOrganise;
