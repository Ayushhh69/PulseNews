/**
 * NotificationSettings - turns notifications for followed topics on or
 * off. Pressing "Turn on notifications" is the only thing in the app that
 * asks the system for notification permission.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectFollowedTopics,
  selectNotificationsEnabled,
} from '../../store/slices/preferencesSlice';
import { disableNotifications, enableNotifications } from '../../store/pushSync';
import {
  notificationService,
  type NotificationStatus,
} from '../../services/notifications/notificationService';
import { space } from '../../constants/colors';
import AppText from '../AppText';
import Button from '../Button';
import SettingsSection from './SettingsSection';

/** The line under the heading for each state the device can be in */
export function describeNotificationState(
  status: NotificationStatus | null,
  enabled: boolean,
  topicCount: number,
): string {
  if (!status) {
    return 'Checking what this device supports…';
  }
  if (status.kind === 'in-app') {
    return 'This device or build has no notification service set up, so nothing can be delivered outside the app. New articles are still announced by the Latest banner on the home screen while the app is open.';
  }
  if (status.permission === 'denied') {
    return 'Notifications from this app are blocked in the system or browser settings. Allow them there, then turn them on here.';
  }
  if (!enabled || status.permission !== 'granted') {
    return status.kind === 'web'
      ? 'Off. When on, this browser shows a notification for new articles on topics you follow, while the app is open in a tab.'
      : 'Off. When on, this device gets a notification for new articles on topics you follow, even when the app is closed.';
  }
  if (topicCount === 0) {
    return 'On, but you follow no topics yet. Follow a topic to be notified about it.';
  }
  const topics = topicCount === 1 ? '1 topic' : `${topicCount} topics`;
  return status.kind === 'web'
    ? `On for ${topics}. This browser is checked about every half hour while the app is open in a tab.`
    : `On for ${topics}.`;
}

const NotificationSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const enabled = useAppSelector(selectNotificationsEnabled);
  const topicCount = useAppSelector(selectFollowedTopics).length;
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    notificationService.getStatus().then(found => {
      if (current) {
        setStatus(found);
      }
    });
    return () => {
      current = false;
    };
  }, []);

  const handleTurnOn = useCallback(async () => {
    setBusy(true);
    try {
      setStatus(await (dispatch(enableNotifications() as any) as Promise<NotificationStatus>));
    } finally {
      setBusy(false);
    }
  }, [dispatch]);

  const handleTurnOff = useCallback(async () => {
    setBusy(true);
    try {
      await dispatch(disableNotifications() as any);
    } finally {
      setBusy(false);
    }
  }, [dispatch]);

  const canDeliver = status !== null && status.kind !== 'in-app';
  const isOn = canDeliver && enabled && status?.permission === 'granted';

  return (
    <SettingsSection title="Notifications">
      <AppText
        variant="meta"
        color="textSecondary"
        accessibilityLiveRegion="polite"
      >
        {describeNotificationState(status, enabled, topicCount)}
      </AppText>
      {canDeliver ? (
        <View style={styles.actions}>
          {isOn ? (
            <Button
              variant="ghost"
              label="Turn off notifications"
              disabled={busy}
              onPress={handleTurnOff}
            />
          ) : (
            <Button
              variant="ghost"
              label="Turn on notifications"
              accessibilityLabel="Turn on notifications; the system will ask for permission"
              disabled={busy}
              onPress={handleTurnOn}
            />
          )}
        </View>
      ) : null}
    </SettingsSection>
  );
};

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', marginTop: space.md },
});

export default NotificationSettings;
