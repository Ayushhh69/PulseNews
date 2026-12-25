/**
 * ListenBar - the controls of Listen mode, shown next to the tab bar while
 * an article is being read aloud (or is paused) and at no other time.
 *
 * It names the article, its place in the queue, and offers pause/resume,
 * next and stop as words. It does not move or animate, so it needs no
 * reduced-motion variant, and it announces a change of article politely.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppSelector } from '../hooks/useAppSelector';
import { selectListen } from '../store/slices/listenSlice';
import { useListen } from '../hooks/useListen';
import { useTheme } from '../hooks/useTheme';
import { useLayout } from '../hooks/useLayout';
import { rule, space } from '../constants/colors';
import AppText from './AppText';
import Button from './Button';

const ListenBar: React.FC = () => {
  const { colors } = useTheme();
  const { gutter } = useLayout();
  const listen = useAppSelector(selectListen);
  const controls = useListen();

  if (listen.status === 'idle') {
    // Speech that failed is reported once, in a line that can be dismissed
    if (!listen.failed) {
      return null;
    }
    return (
      <View
        accessibilityRole="alert"
        style={[
          styles.bar,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
            paddingHorizontal: gutter,
          },
        ]}
      >
        <AppText variant="meta" color="textSecondary" style={styles.text}>
          This device could not read the article aloud.
        </AppText>
        <Button variant="quiet" label="Dismiss" onPress={controls.stop} />
      </View>
    );
  }

  const current = listen.queue[listen.index];
  const playing = listen.status === 'playing';
  const position =
    listen.queue.length > 1
      ? ` · ${listen.index + 1} of ${listen.queue.length}`
      : '';
  const hasNext = listen.index + 1 < listen.queue.length;

  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Listen controls"
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceElevated,
          borderColor: colors.border,
          paddingHorizontal: gutter,
        },
      ]}
    >
      <View style={styles.text}>
        <AppText variant="label" color="textSecondary">
          {playing ? 'Listening' : 'Paused'}
          {position}
        </AppText>
        <AppText
          variant="meta"
          numberOfLines={1}
          accessibilityLiveRegion="polite"
        >
          {current ? `${current.title} — ${current.source}` : ''}
        </AppText>
      </View>
      <Button
        variant="quiet"
        label={playing ? 'Pause' : 'Resume'}
        accessibilityLabel={playing ? 'Pause reading' : 'Resume reading'}
        onPress={playing ? controls.pause : controls.resume}
      />
      {hasNext ? (
        <Button
          variant="quiet"
          label="Next"
          accessibilityLabel="Skip to the next article"
          onPress={controls.next}
        />
      ) : null}
      <Button
        variant="quiet"
        label="Stop"
        accessibilityLabel="Stop reading"
        onPress={controls.stop}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xs,
    borderTopWidth: rule.hair,
    borderBottomWidth: rule.hair,
  },
  text: { flex: 1, minWidth: 0 },
});

export default ListenBar;
