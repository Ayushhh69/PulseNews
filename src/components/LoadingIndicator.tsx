/**
 * LoadingIndicator - Loading states for lists and screens.
 * The skeleton is drawn in the shape of what is coming: ruled index rows,
 * each a few lines of type beside a small plate.
 */
import React, { memo, useEffect, useRef } from 'react';
import { View, ActivityIndicator, StyleSheet, Animated } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { radius, rule, space } from '../constants/colors';

interface LoadingIndicatorProps {
  /** Show skeleton rows (for initial load) or spinner (for load more) */
  variant?: 'skeleton' | 'spinner';
  /** Number of skeleton rows to show */
  count?: number;
}

/** Skeleton row placeholder that pulses, and holds still under reduced motion */
const SkeletonCard: React.FC = () => {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity, reducedMotion]);

  const block = { backgroundColor: colors.skeleton };

  return (
    <Animated.View
      style={[
        styles.skeletonCard,
        { borderBottomColor: colors.border, opacity },
      ]}
    >
      <View style={styles.skeletonContent}>
        <View style={styles.skeletonMetaRow}>
          <View style={[styles.skeletonSource, block]} />
          <View style={[styles.skeletonDate, block]} />
        </View>
        <View style={[styles.skeletonTitle, block]} />
        <View style={[styles.skeletonTitleShort, block]} />
        <View style={[styles.skeletonDescription, block]} />
      </View>
      <View style={[styles.skeletonImage, block]} />
    </Animated.View>
  );
};

const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  variant = 'spinner',
  count = 3,
}) => {
  const { colors } = useTheme();

  if (variant === 'skeleton') {
    return (
      <View
        style={styles.skeletonContainer}
        accessibilityRole="progressbar"
        accessibilityLabel="Loading articles"
      >
        {Array.from({ length: count }).map((_, index) => (
          <SkeletonCard key={index} />
        ))}
      </View>
    );
  }

  return (
    <View style={styles.spinnerContainer}>
      <ActivityIndicator
        size="small"
        color={colors.primary}
        accessibilityLabel="Loading more articles"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  spinnerContainer: {
    paddingVertical: space.lg,
    alignItems: 'center',
  },
  skeletonContainer: {
    paddingTop: space.xs,
  },
  skeletonCard: {
    flexDirection: 'row',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: rule.hair,
  },
  skeletonImage: {
    width: 96,
    height: 96,
    borderRadius: radius.card,
  },
  skeletonContent: {
    flex: 1,
  },
  skeletonMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: space.sm,
  },
  skeletonSource: {
    width: 96,
    height: 12,
    borderRadius: radius.card,
  },
  skeletonDate: {
    width: 64,
    height: 12,
    borderRadius: radius.card,
  },
  skeletonTitle: {
    width: '100%',
    height: 16,
    borderRadius: radius.card,
    marginBottom: space.xs,
  },
  skeletonTitleShort: {
    width: '70%',
    height: 16,
    borderRadius: radius.card,
    marginBottom: space.sm,
  },
  skeletonDescription: {
    width: '90%',
    height: 12,
    borderRadius: radius.card,
  },
});

export default memo(LoadingIndicator);
