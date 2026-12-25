/**
 * CategoryFilter - The feed's sections as a typeset tab row.
 * Scrolls sideways rather than wrapping; the current section carries the
 * pigment underline.
 */
import React, { memo, useCallback, useRef } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { CATEGORIES, type Category } from '../constants/categories';
import { useTheme } from '../hooks/useTheme';
import { layout, rule, space } from '../constants/colors';
import AppText from './AppText';

interface CategoryFilterProps {
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
}

interface WebPressState {
  pressed: boolean;
  hovered?: boolean;
}

const CategoryFilter: React.FC<CategoryFilterProps> = ({
  selectedCategory,
  onSelectCategory,
}) => {
  const { colors } = useTheme();
  const scrollRef = useRef<ScrollView>(null);

  const renderPill = useCallback(
    (category: Category) => {
      const isActive = category.id === selectedCategory;

      return (
        <Pressable
          key={category.id}
          accessibilityRole="tab"
          accessibilityState={{ selected: isActive }}
          style={state => [
            styles.pill,
            {
              borderBottomColor: isActive ? colors.primary : colors.surface,
              backgroundColor:
                (state as WebPressState).hovered || state.pressed
                  ? colors.surfaceElevated
                  : colors.surface,
            },
          ]}
          onPress={() => onSelectCategory(category.id)}
        >
          <AppText
            variant="label"
            color={isActive ? 'text' : 'inactivePillText'}
          >
            {category.label}
          </AppText>
        </Pressable>
      );
    },
    [selectedCategory, colors, onSelectCategory],
  );

  return (
    <View style={[styles.container, { borderBottomColor: colors.border }]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        accessibilityRole="tablist"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {CATEGORIES.map(renderPill)}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: rule.hair,
  },
  scrollContent: {
    gap: space.lg,
  },
  pill: {
    minHeight: layout.control,
    minWidth: layout.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    borderBottomWidth: 2,
  },
});

export default memo(CategoryFilter);
