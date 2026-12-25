/**
 * Rule - a single hairline across the page.
 * The lighter rule parts rows; `strong` draws the edge colour where a rule
 * has to be seen against a tinted band. `double` is accepted and ignored so
 * older call sites still compile: the system has one rule weight.
 */
import React, { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import { rule } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

interface RuleProps {
  double?: boolean;
  /** An ink rule instead of the lighter hairline colour */
  strong?: boolean;
}

const Rule: React.FC<RuleProps> = ({ strong = false }) => {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.hair,
        { backgroundColor: strong ? colors.borderStrong : colors.border },
      ]}
    />
  );
};

const styles = StyleSheet.create({
  hair: {
    height: rule.hair,
    alignSelf: 'stretch',
  },
});

export default memo(Rule);
