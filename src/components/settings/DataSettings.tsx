/**
 * DataSettings - what the app keeps, and the ways to take it out, bring it
 * back or clear it: backup, reading history, the news kept for offline.
 */
import React, { useCallback, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { useStore } from 'react-redux';
import { useTheme } from '../../hooks/useTheme';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import { clearHistory, restoreHistory } from '../../store/slices/historySlice';
import { exportBackup, importBackup } from '../../store/backupActions';
import type { RootState } from '../../store/rootReducer';
import { clearStoredCache } from '../../api/requestCache';
import {
  canPickFile,
  pickTextFile,
  saveTextFile,
} from '../../utils/deliverText';
import { APP_CONFIG } from '../../constants/config';
import { fonts, radius, rule, space, type } from '../../constants/colors';
import type { Article } from '../../types/article';
import AppText from '../AppText';
import Button from '../Button';
import Rule from '../Rule';
import StatusNotice from '../StatusNotice';
import SettingsSection from './SettingsSection';

interface HistorySnapshot {
  readArticleIds: string[];
  recentlyViewed: Article[];
}

const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

const DataSettings: React.FC = () => {
  const { colors } = useTheme();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const readArticleIds = useAppSelector(s => s.history.readArticleIds);
  const recentlyViewed = useAppSelector(s => s.history.recentlyViewed);

  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(
    null,
  );
  const [pasted, setPasted] = useState('');
  const [pasting, setPasting] = useState(!canPickFile);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [cleared, setCleared] = useState<HistorySnapshot | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);

  const handleExport = useCallback(async () => {
    const text = exportBackup(store.getState());
    const day = new Date().toISOString().slice(0, 10);
    const outcome = await saveTextFile(
      `pulsenews-backup-${day}.json`,
      text,
      'application/json',
    );
    setNote(
      outcome === 'failed'
        ? { text: 'The backup could not be saved here.', error: true }
        : outcome === 'downloaded'
        ? { text: 'Backup downloaded. Keep the file somewhere safe.' }
        : null,
    );
  }, [store]);

  const applyImport = useCallback(
    (text: string) => {
      const outcome = dispatch(importBackup(text));
      if (!outcome.ok) {
        setNote({ text: outcome.reason, error: true });
        return;
      }
      setPasted('');
      setNote({
        text: `Backup brought in: ${plural(
          outcome.savedAdded,
          'saved article',
        )}, ${plural(outcome.listsAdded, 'list')} and ${plural(
          outcome.topicsAdded,
          'topic',
        )} added. Nothing already here was removed.`,
      });
    },
    [dispatch],
  );

  const handlePickFile = useCallback(async () => {
    const text = await pickTextFile();
    if (text === null) {
      setNote({
        text: 'That file could not be read. A backup is a .json file under 5 MB.',
        error: true,
      });
      return;
    }
    applyImport(text);
  }, [applyImport]);

  const handleClearHistory = useCallback(() => {
    setCleared({ readArticleIds, recentlyViewed });
    setConfirmingClear(false);
    dispatch(clearHistory());
  }, [dispatch, readArticleIds, recentlyViewed]);

  const readCount = readArticleIds.length;
  const hasHistory = readCount > 0 || recentlyViewed.length > 0;

  return (
    <>
      <SettingsSection
        title="Backup"
        help="There is no account: what you save lives on this device. A backup is one file holding your saved articles, lists, notes, topics, muted sources and keywords, saved searches and reading settings. Bring it in on another device or browser to continue there."
      >
        <View style={styles.buttons}>
          <Button variant="ghost" label="Save a backup" onPress={handleExport} />
          {canPickFile ? (
            <Button
              variant="ghost"
              label="Bring in a backup file"
              onPress={handlePickFile}
            />
          ) : null}
          {canPickFile && !pasting ? (
            <Button
              variant="quiet"
              label="Paste one instead"
              onPress={() => setPasting(true)}
            />
          ) : null}
        </View>
        {pasting ? (
          <View style={styles.paste}>
            <TextInput
              style={[
                styles.pasteInput,
                {
                  color: colors.text,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.searchBackground,
                },
              ]}
              value={pasted}
              onChangeText={setPasted}
              multiline
              placeholder="Paste the text of a backup here"
              placeholderTextColor={colors.textTertiary}
              selectionColor={colors.primary}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Backup text"
            />
            <Button
              variant="ghost"
              label="Bring in this backup"
              disabled={pasted.trim() === ''}
              style={styles.start}
              onPress={() => applyImport(pasted)}
            />
          </View>
        ) : null}
        {note ? (
          <AppText
            variant="meta"
            color={note.error ? 'error' : 'textSecondary'}
            accessibilityRole={note.error ? 'alert' : undefined}
            accessibilityLiveRegion="polite"
            style={styles.note}
          >
            {note.text}
          </AppText>
        ) : null}
      </SettingsSection>

      <Rule />
      <SettingsSection
        title="Reading history"
        help={
          hasHistory
            ? `${plural(
                readCount,
                'article',
              )} marked as read. Opened articles are kept on this device, up to ${
                APP_CONFIG.MAX_RECENT_VIEWED
              }, and listed under Saved, History.`
            : 'No articles have been opened yet.'
        }
      >
        {hasHistory && !confirmingClear ? (
          <Button
            variant="ghost"
            destructive
            label="Clear history"
            style={styles.start}
            onPress={() => setConfirmingClear(true)}
          />
        ) : null}
        {confirmingClear ? (
          <StatusNotice
            title="Clear the reading history?"
            message="Read marks on the feed are cleared with it."
            actions={[
              { label: 'Cancel', onPress: () => setConfirmingClear(false) },
              {
                label: 'Clear history',
                destructive: true,
                onPress: handleClearHistory,
              },
            ]}
          />
        ) : null}
        {cleared && !hasHistory ? (
          <StatusNotice
            title="Reading history cleared"
            actions={[
              {
                label: 'Undo',
                onPress: () => {
                  dispatch(restoreHistory(cleared));
                  setCleared(null);
                },
              },
            ]}
          />
        ) : null}
      </SettingsSection>

      <Rule />
      <SettingsSection
        title="News kept for offline"
        help="The last feeds and searches loaded are kept on this device so the app opens without a connection and asks the news services less often. Clearing them removes nothing you saved."
      >
        <Button
          variant="ghost"
          label={cacheCleared ? 'Cleared' : 'Clear kept news'}
          disabled={cacheCleared}
          style={styles.start}
          onPress={async () => {
            await clearStoredCache();
            setCacheCleared(true);
          }}
        />
      </SettingsSection>
    </>
  );
};

const styles = StyleSheet.create({
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
  },
  paste: {
    marginTop: space.md,
    gap: space.xs,
  },
  pasteInput: {
    minHeight: 120,
    borderWidth: rule.hair,
    borderRadius: radius.card,
    padding: space.sm,
    fontFamily: fonts.body,
    fontSize: type.sm,
    textAlignVertical: 'top',
  },
  start: {
    alignSelf: 'flex-start',
  },
  note: {
    marginTop: space.sm,
  },
});

export default DataSettings;
