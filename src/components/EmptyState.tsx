/**
 * EmptyState - Configurable empty/error state component.
 * Says what belongs here (or what broke) and offers the one action that
 * helps. Set left, like the rest of the page.
 */
import React, { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import { space } from '../constants/colors';
import AppText from './AppText';
import Button from './Button';

interface EmptyStateProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  message,
  actionLabel,
  onAction,
}) => {
  return (
    <View style={styles.container}>
      <AppText variant="title" headingLevel={2} style={styles.title}>
        {title}
      </AppText>
      <AppText color="textSecondary" style={styles.message}>
        {message}
      </AppText>
      {actionLabel && onAction && (
        <Button
          variant="primary"
          label={actionLabel}
          onPress={onAction}
          style={styles.button}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingTop: space.xl,
    paddingBottom: space.xl,
    alignItems: 'flex-start',
  },
  title: {
    marginBottom: space.xs,
  },
  message: {
    maxWidth: 520,
    marginBottom: space.lg,
  },
  button: {
    paddingHorizontal: space.lg,
  },
});

export default memo(EmptyState);
