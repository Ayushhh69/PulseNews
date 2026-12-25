/**
 * RemovableList - a ruled list of names, each with one action that takes
 * it off the list (unfollow a topic, unmute a publisher).
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { layout, rule } from '../../constants/colors';
import AppText from '../AppText';
import Button from '../Button';

interface RemovableListProps {
  items: string[];
  actionLabel: string;
  /** Spoken label for one item's action, e.g. "Unfollow climate" */
  actionAccessibilityLabel: (item: string) => string;
  onRemove: (item: string) => void;
}

const RemovableList: React.FC<RemovableListProps> = ({
  items,
  actionLabel,
  actionAccessibilityLabel,
  onRemove,
}) => {
  const { colors } = useTheme();
  return (
    <View>
      {items.map(item => (
        <View
          key={item}
          style={[styles.row, { borderTopColor: colors.border }]}
        >
          <AppText color="textSecondary" numberOfLines={1} style={styles.name}>
            {item}
          </AppText>
          <Button
            variant="quiet"
            label={actionLabel}
            accessibilityLabel={actionAccessibilityLabel(item)}
            onPress={() => onRemove(item)}
          />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: layout.control,
    borderTopWidth: rule.hair,
  },
  name: {
    flex: 1,
    minWidth: 0,
  },
});

export default RemovableList;
