/**
 * StatusNotice - an inline band that reports a state of the screen and
 * offers what to do about it: a failed refresh, a removal that can be
 * undone, a question before something is cleared. It sits in the page
 * (never a modal or a toast) and is announced to assistive technology.
 */
import React, { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import AppText from './AppText';
import Button from './Button';
import { radius, rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

interface NoticeAction {
  label: string;
  onPress: () => void;
  /** The destructive choice in a confirmation */
  destructive?: boolean;
  accessibilityLabel?: string;
}

interface StatusNoticeProps {
  title: string;
  message?: string;
  /** "error" sets the title in the error colour and announces assertively */
  tone?: 'neutral' | 'error';
  actions?: NoticeAction[];
}

const StatusNotice: React.FC<StatusNoticeProps> = ({
  title,
  message,
  tone = 'neutral',
  actions = [],
}) => {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceElevated,
          borderColor: tone === 'error' ? colors.error : colors.border,
        },
      ]}
    >
      <View style={styles.words}>
        <AppText variant="heading" color={tone === 'error' ? 'error' : 'text'}>
          {title}
        </AppText>
        {message ? (
          <AppText variant="meta" color="textSecondary">
            {message}
          </AppText>
        ) : null}
      </View>
      {actions.length > 0 && (
        <View style={styles.actions}>
          {actions.map(action => (
            <Button
              key={action.label}
              variant="ghost"
              label={action.label}
              destructive={action.destructive}
              accessibilityLabel={action.accessibilityLabel}
              onPress={action.onPress}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    marginTop: space.sm,
    borderWidth: rule.hair,
    borderRadius: radius.card,
  },
  words: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 240,
    minWidth: 0,
  },
  actions: {
    flexDirection: 'row',
    gap: space.xs,
  },
});

export default memo(StatusNotice);
