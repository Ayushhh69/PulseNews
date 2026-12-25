/**
 * CollectionScreen - one named list of saved articles: read them, take one
 * off the list, rename or delete the list, and export it as Markdown or
 * plain text.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { selectBookmarks } from '../store/slices/bookmarksSlice';
import {
  articlesOfList,
  deleteList,
  removeFromList,
  renameList,
  selectList,
  selectLists,
  selectNotes,
  MAX_LIST_NAME,
  normalizeListName,
} from '../store/slices/collectionsSlice';
import {
  exportFileName,
  listToMarkdown,
  listToPlainText,
} from '../utils/exportList';
import { canCopy, copyText, saveTextFile } from '../utils/deliverText';
import ArticleCard from '../components/ArticleCard';
import AppText from '../components/AppText';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import InlineField from '../components/InlineField';
import ScreenHeader from '../components/ScreenHeader';
import StatusNotice from '../components/StatusNotice';
import { layout, space } from '../constants/colors';
import type { Article } from '../types/article';
import type { CollectionScreenProps } from '../navigation/types';

const CollectionScreen: React.FC<CollectionScreenProps> = ({
  route,
  navigation,
}) => {
  const { colors } = useTheme();
  const { container } = useLayout();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { listId } = route.params;
  const list = useAppSelector(state => selectList(state, listId));
  const lists = useAppSelector(selectLists);
  const saved = useAppSelector(selectBookmarks);
  const notes = useAppSelector(selectNotes);
  const articles = useMemo(() => articlesOfList(list, saved), [list, saved]);

  const [renaming, setRenaming] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const handleArticlePress = useCallback(
    (article: Article) => navigation.navigate('ArticleDetail', { article }),
    [navigation],
  );

  const handleRemove = useCallback(
    (article: Article) => {
      dispatch(removeFromList({ listId, articleId: article.id }));
    },
    [dispatch, listId],
  );

  const handleRename = useCallback(
    (text: string): string | void => {
      const name = normalizeListName(text);
      if (
        lists.some(
          l => l.id !== listId && l.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        return `There is already a list called ${name}.`;
      }
      dispatch(renameList({ id: listId, name }));
      setRenaming(false);
    },
    [dispatch, lists, listId],
  );

  if (!list) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <View style={container}>
          <ScreenHeader
            title="List"
            onBack={() => navigation.goBack()}
            backLabel="Back to Saved"
          />
          <EmptyState
            title="This list is gone"
            message="It was deleted. The articles that were on it are still saved."
          />
        </View>
      </View>
    );
  }

  const exportAs = async (kind: 'markdown' | 'text' | 'copy') => {
    const outcome =
      kind === 'markdown'
        ? await saveTextFile(
            exportFileName(list.name, 'md'),
            listToMarkdown(list.name, articles, notes),
            'text/markdown',
          )
        : kind === 'text'
        ? await saveTextFile(
            exportFileName(list.name, 'txt'),
            listToPlainText(list.name, articles, notes),
          )
        : await copyText(listToPlainText(list.name, articles, notes));
    setNote(
      outcome === 'downloaded'
        ? 'The file was downloaded.'
        : outcome === 'copied'
        ? 'The list was copied.'
        : outcome === 'failed'
        ? 'The list could not be exported here.'
        : null,
    );
  };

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
              title={list.name}
              onBack={() => navigation.goBack()}
              backLabel="Back to Saved"
              note={`${articles.length} ${
                articles.length === 1 ? 'article' : 'articles'
              }`}
            />

            <View style={styles.actions}>
              {articles.length > 0 ? (
                <>
                  <Button
                    variant="ghost"
                    label="Export Markdown"
                    accessibilityLabel="Export this list as a Markdown file"
                    onPress={() => exportAs('markdown')}
                  />
                  <Button
                    variant="ghost"
                    label={canCopy ? 'Copy as text' : 'Share as text'}
                    onPress={() => exportAs(canCopy ? 'copy' : 'text')}
                  />
                </>
              ) : null}
              <Button
                variant="quiet"
                label={renaming ? 'Cancel' : 'Rename'}
                onPress={() => {
                  setRenaming(value => !value);
                  setConfirmingDelete(false);
                }}
              />
              <Button
                variant="quiet"
                destructive
                label="Delete list"
                onPress={() => {
                  setConfirmingDelete(true);
                  setRenaming(false);
                }}
              />
            </View>

            {note ? (
              <AppText
                variant="meta"
                color="textSecondary"
                accessibilityLiveRegion="polite"
                style={styles.note}
              >
                {note}
              </AppText>
            ) : null}

            {renaming ? (
              <View style={styles.note}>
                <InlineField
                  label="New name for this list"
                  placeholder="List name"
                  actionLabel="Rename"
                  initialValue={list.name}
                  maxLength={MAX_LIST_NAME}
                  autoFocus
                  onSubmit={handleRename}
                />
              </View>
            ) : null}

            {confirmingDelete ? (
              <StatusNotice
                title={`Delete the list ${list.name}?`}
                message="Its articles stay saved. Only the list is removed."
                actions={[
                  {
                    label: 'Cancel',
                    onPress: () => setConfirmingDelete(false),
                  },
                  {
                    label: 'Delete list',
                    destructive: true,
                    onPress: () => {
                      dispatch(deleteList(listId));
                      navigation.goBack();
                    },
                  },
                ]}
              />
            ) : null}

            {articles.length === 0 ? (
              <EmptyState
                title="Nothing on this list yet"
                message="Open a saved article and choose Add to list."
              />
            ) : (
              articles.map(article => (
                <View key={article.id}>
                  <ArticleCard
                    article={article}
                    onPress={handleArticlePress}
                    onBookmarkPress={handleRemove}
                    isBookmarked
                    bookmarkLabel="Take off list"
                  />
                  {notes[article.id] ? (
                    <AppText
                      variant="summary"
                      color="textSecondary"
                      style={[
                        styles.articleNote,
                        { borderLeftColor: colors.border },
                      ]}
                    >
                      {notes[article.id]}
                    </AppText>
                  ) : null}
                </View>
              ))
            )}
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
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.xs,
    paddingBottom: space.sm,
  },
  note: { paddingBottom: space.sm },
  articleNote: {
    borderLeftWidth: 2,
    paddingLeft: space.sm,
    marginTop: space.xs,
    marginBottom: space.sm,
  },
});

export default CollectionScreen;
