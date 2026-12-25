/**
 * SettingsSection - the frame every settings section shares: a title, a
 * line of help under it, then the controls.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import AppText from '../AppText';
import { space } from '../../constants/colors';

interface SettingsSectionProps {
  title: string;
  help?: string;
  children?: React.ReactNode;
}

const SettingsSection: React.FC<SettingsSectionProps> = ({
  title,
  help,
  children,
}) => (
  <View style={styles.section}>
    <AppText variant="title" headingLevel={2}>
      {title}
    </AppText>
    {help ? (
      <AppText variant="meta" color="textSecondary" style={styles.help}>
        {help}
      </AppText>
    ) : (
      <View style={styles.gap} />
    )}
    {children}
  </View>
);

const styles = StyleSheet.create({
  section: {
    paddingVertical: space.lg,
  },
  help: {
    marginTop: space.xxs,
    marginBottom: space.md,
  },
  gap: {
    height: space.md,
  },
});

export default SettingsSection;
