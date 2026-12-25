/**
 * SearchBar - Text input with clear button.
 */
import React, { memo } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { fonts, layout, radius, rule, space, type } from '../constants/colors';
import Button from './Button';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  testID?: string;
}

const SearchBar: React.FC<SearchBarProps> = ({
  value,
  onChangeText,
  onSubmit,
  placeholder = 'Search news...',
  autoFocus = false,
  testID,
}) => {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.searchBackground,
          borderColor: colors.borderStrong,
        },
      ]}
    >
      <TextInput
        testID={testID}
        style={[styles.input, { color: colors.text }]}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.primary}
        autoFocus={autoFocus}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search news"
      />
      {value.length > 0 && (
        <Button
          variant="quiet"
          label="Clear"
          accessibilityLabel="Clear the search"
          onPress={() => onChangeText('')}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.card,
    borderWidth: rule.hair,
    minHeight: layout.control + 4,
    paddingRight: space.xxs,
  },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    fontFamily: fonts.body,
    fontSize: type.md,
    paddingVertical: 0,
    paddingHorizontal: space.sm,
  },
});

export default memo(SearchBar);
