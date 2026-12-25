/**
 * NotificationBanner - In-app notice of the newest article in the feed.
 * A band in the one pigment that slides down from the top; under reduced
 * motion it appears and leaves without sliding.
 */
import React, { useEffect, useRef, memo } from 'react';
import { View, Pressable, StyleSheet, Animated, Platform } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { layout, motion, space } from '../constants/colors';
import AppText from './AppText';
import Button from './Button';

interface NotificationBannerProps {
  visible: boolean;
  title: string;
  message: string;
  onPress?: () => void;
  onDismiss: () => void;
}

const HIDDEN_OFFSET = -160;

const NotificationBanner: React.FC<NotificationBannerProps> = ({
  visible,
  title,
  message,
  onPress,
  onDismiss,
}) => {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const translateY = useRef(new Animated.Value(HIDDEN_OFFSET)).current;

  useEffect(() => {
    if (visible) {
      if (reducedMotion) {
        translateY.setValue(0);
      } else {
        Animated.timing(translateY, {
          toValue: 0,
          duration: motion.short,
          useNativeDriver: true,
        }).start();
      }

      // Auto-dismiss after 5 seconds
      const timer = setTimeout(() => {
        dismiss();
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      translateY.setValue(HIDDEN_OFFSET);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const dismiss = () => {
    if (reducedMotion) {
      translateY.setValue(HIDDEN_OFFSET);
      onDismiss();
      return;
    }
    Animated.timing(translateY, {
      toValue: HIDDEN_OFFSET,
      duration: motion.short,
      useNativeDriver: true,
    }).start(() => onDismiss());
  };

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      accessibilityRole="alert"
      style={[
        styles.container,
        {
          backgroundColor: colors.primary,
          transform: [{ translateY }],
        },
      ]}
    >
      <View style={styles.inner}>
        <Pressable
          style={styles.content}
          accessibilityRole="button"
          onPress={() => {
            onPress?.();
            dismiss();
          }}
        >
          <AppText variant="heading" color="primaryText" numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="meta" color="primaryText" numberOfLines={2}>
            {message}
          </AppText>
        </Pressable>
        <Button
          variant="primary"
          label="Dismiss"
          onPress={dismiss}
          style={[styles.closeButton, { borderColor: colors.primaryText }]}
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 500,
    // Clears the status bar on a phone; the web build has none.
    paddingTop: Platform.OS === 'web' ? space.sm : 50,
    paddingBottom: space.sm,
  },
  inner: {
    width: '100%',
    maxWidth: layout.container,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
  },
  content: {
    flex: 1,
    minWidth: 0,
    minHeight: layout.control,
    justifyContent: 'center',
  },
  closeButton: {
    paddingHorizontal: space.sm,
  },
});

export default memo(NotificationBanner);
