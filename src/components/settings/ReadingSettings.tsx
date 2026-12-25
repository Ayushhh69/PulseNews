/**
 * ReadingSettings - what the lists show: photographs, and stories already
 * opened.
 */
import React from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import AppText from '../AppText';
import SettingsSection from './SettingsSection';
import { SHORTCUTS } from '../../hooks/useWebShortcuts';
import { space } from '../../constants/colors';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectDataSaver,
  selectHideRead,
  setDataSaver,
  setHideRead,
} from '../../store/slices/settingsSlice';
import Rule from '../Rule';
import OnOffSetting from './OnOffSetting';

const ReadingSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const dataSaver = useAppSelector(selectDataSaver);
  const hideRead = useAppSelector(selectHideRead);

  return (
    <>
      <OnOffSetting
        title="Hide stories you have read"
        help="Leaves stories you have opened out of Today and For you. Search and Saved still show them."
        value={hideRead}
        onChange={value => dispatch(setHideRead(value))}
      />
      <Rule />
      <OnOffSetting
        title="Text only"
        help="Leaves photographs out of the lists and articles. Pages load faster and use less data, and the publishers’ image servers are not contacted."
        value={dataSaver}
        onChange={value => dispatch(setDataSaver(value))}
      />
      {Platform.OS === 'web' ? (
        <>
          <Rule />
          <SettingsSection
            title="Keyboard"
            help="With a keyboard, these keys work anywhere outside a text field."
          >
            {SHORTCUTS.map(shortcut => (
              <View key={shortcut.keys} style={styles.keyRow}>
                <AppText variant="label" style={styles.keys}>
                  {shortcut.keys}
                </AppText>
                <AppText variant="meta" color="textSecondary">
                  {shortcut.does}
                </AppText>
              </View>
            ))}
          </SettingsSection>
        </>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  keyRow: { flexDirection: 'row', gap: space.md, paddingVertical: space.xxs },
  keys: { width: 72 },
});

export default ReadingSettings;
