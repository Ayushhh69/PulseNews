/**
 * ChoiceList - one choice out of many (a country, a language), where a
 * Segmented row would not fit. Closed, it shows the current choice and a
 * Change button; open, it lists every option in the page, the way the app
 * asks its other questions (no modal, no native picker).
 */
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import AppText from './AppText';
import Button from './Button';
import { space } from '../constants/colors';

export interface ChoiceOption {
  code: string;
  label: string;
}

interface ChoiceListProps {
  /** Names the group for assistive technology, e.g. "Country" */
  label: string;
  options: ChoiceOption[];
  value: string;
  onChange: (code: string) => void;
}

const ChoiceList: React.FC<ChoiceListProps> = ({
  label,
  options,
  value,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const current = options.find(option => option.code === value);

  return (
    <View>
      <View style={styles.row}>
        <AppText variant="heading" style={styles.current}>
          {label}: {current?.label ?? value}
        </AppText>
        <Button
          variant="quiet"
          label={open ? 'Close' : 'Change'}
          accessibilityLabel={
            open ? `Close the ${label} list` : `Change ${label}`
          }
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
        />
      </View>
      {open && (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
          style={styles.options}
        >
          {options.map(option => (
            <Button
              key={option.code}
              variant="ghost"
              label={option.label}
              selected={option.code === value}
              onPress={() => {
                onChange(option.code);
                setOpen(false);
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  current: {
    flex: 1,
    minWidth: 0,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs,
    paddingTop: space.xs,
    paddingBottom: space.sm,
  },
});

export default ChoiceList;
