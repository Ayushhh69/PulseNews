/**
 * ScreenHeader - the top of every screen: where you are, the way back when
 * the screen is one level down, and at most one action.
 *
 * On a phone a tab's own screen also carries the link to Settings, which is
 * not in the tab bar; on a wide screen the top bar holds that link.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AppText from './AppText';
import Button from './Button';
import { layout, space } from '../constants/colors';
import { useLayout } from '../hooks/useLayout';

interface ScreenHeaderProps {
  title: string;
  /** One level down: shows Back */
  onBack?: () => void;
  /** Where Back leads, for assistive technology: "Back to Saved" */
  backLabel?: string;
  /** A tab's own screen: offers Settings on a phone */
  root?: boolean;
  /** The screen's one action, set at the right */
  action?: React.ReactNode;
  /** A line under the title */
  note?: string;
}

const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  onBack,
  backLabel,
  root = false,
  action,
  note,
}) => {
  const { isWide } = useLayout();
  const navigation = useNavigation<{ navigate(name: string): void }>();

  return (
    <View style={styles.header}>
      {onBack ? (
        <View style={styles.backRow}>
          <Button
            variant="quiet"
            label="Back"
            accessibilityLabel={backLabel ?? 'Back'}
            style={styles.back}
            onPress={onBack}
          />
        </View>
      ) : null}
      <View style={styles.titleRow}>
        <AppText
          variant={onBack ? 'statement' : 'display'}
          headingLevel={1}
          style={styles.title}
        >
          {title}
        </AppText>
        {action}
        {root && !isWide ? (
          <Button
            variant="quiet"
            label="Settings"
            style={styles.edge}
            onPress={() => navigation.navigate('SettingsTab')}
          />
        ) : null}
      </View>
      {note ? (
        <AppText variant="meta" color="textSecondary" style={styles.note}>
          {note}
        </AppText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingTop: space.md,
    paddingBottom: space.sm,
  },
  backRow: {
    flexDirection: 'row',
    marginBottom: space.xs,
  },
  back: {
    marginLeft: -space.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    minHeight: layout.control,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  edge: {
    marginRight: -space.xs,
  },
  note: {
    marginTop: space.xxs,
    maxWidth: layout.measure,
  },
});

export default ScreenHeader;
