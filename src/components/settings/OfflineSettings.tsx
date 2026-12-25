/**
 * OfflineSettings - whether saving an article also stores its full text,
 * how much room the offline copies take, and a way to remove them.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectOfflineReading,
  setOfflineReading,
} from '../../store/slices/settingsSlice';
import { selectOfflineUsage } from '../../store/slices/offlineSlice';
import {
  offlineLimits,
  removeAllOfflineCopies,
} from '../../store/offlineSync';
import { formatSize } from '../../utils/offlineBudget';
import { space } from '../../constants/colors';
import AppText from '../AppText';
import Button from '../Button';
import Segmented from '../Segmented';
import SettingsSection from './SettingsSection';

type Choice = 'on' | 'off';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

const OfflineSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const enabled = useAppSelector(selectOfflineReading);
  const usage = useAppSelector(selectOfflineUsage);
  const limits = offlineLimits();

  return (
    <SettingsSection
      title="Offline reading"
      help="When on, saving an article also stores its full text and lead image on this device, so it can be read with no connection. The text is fetched from the publisher's page by the app's reader service and is kept only here. When space runs out, the copies saved longest ago are removed first; the articles stay saved."
    >
      <Segmented<Choice>
        label="Store full text when saving"
        value={enabled ? 'on' : 'off'}
        onChange={value => dispatch(setOfflineReading(value === 'on'))}
        options={OPTIONS}
      />
      <AppText variant="meta" color="textSecondary" style={styles.usage}>
        {usage.fullCount === 1
          ? '1 article with full text'
          : `${usage.fullCount} articles with full text`}
        {' · '}
        {formatSize(usage.chars)} of {formatSize(limits.maxTotalChars)} used
      </AppText>
      {usage.chars > 0 ? (
        <View style={styles.actions}>
          <Button
            variant="ghost"
            destructive
            label="Remove offline copies"
            accessibilityLabel="Remove the offline copies; the articles stay saved"
            onPress={() => dispatch(removeAllOfflineCopies() as any)}
          />
        </View>
      ) : null}
    </SettingsSection>
  );
};

const styles = StyleSheet.create({
  usage: { marginTop: space.md },
  actions: { flexDirection: 'row', marginTop: space.md },
});

export default OfflineSettings;
