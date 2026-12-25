/**
 * InlineField - a one-line text field with the button that submits it:
 * name a list, mute a keyword, follow a topic.
 */
import React, { useCallback, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { fonts, layout, radius, rule, space, type } from '../constants/colors';
import AppText from './AppText';
import Button from './Button';

interface InlineFieldProps {
  /** Names the field for assistive technology */
  label: string;
  placeholder: string;
  actionLabel: string;
  /**
   * Called with the trimmed text. Return a sentence to refuse it (shown
   * under the field); return nothing to accept it, which clears the field.
   */
  onSubmit: (text: string) => string | void;
  maxLength?: number;
  initialValue?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}

const InlineField: React.FC<InlineFieldProps> = ({
  label,
  placeholder,
  actionLabel,
  onSubmit,
  maxLength = 60,
  initialValue = '',
  disabled = false,
  autoFocus = false,
}) => {
  const { colors } = useTheme();
  const [text, setText] = useState(initialValue);
  const [note, setNote] = useState<string | null>(null);

  const submit = useCallback(() => {
    const value = text.trim();
    if (!value) {
      return;
    }
    const refusal = onSubmit(value);
    if (refusal) {
      setNote(refusal);
    } else {
      setText('');
      setNote(null);
    }
  }, [text, onSubmit]);

  return (
    <View>
      <View style={styles.row}>
        <View
          style={[
            styles.field,
            {
              backgroundColor: colors.searchBackground,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <TextInput
            style={[styles.input, { color: colors.text }]}
            value={text}
            onChangeText={value => {
              setText(value);
              setNote(null);
            }}
            onSubmitEditing={submit}
            editable={!disabled}
            maxLength={maxLength}
            placeholder={placeholder}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.primary}
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus={autoFocus}
            accessibilityLabel={label}
          />
        </View>
        <Button
          variant="ghost"
          label={actionLabel}
          disabled={disabled || text.trim() === ''}
          onPress={submit}
        />
      </View>
      {note ? (
        <AppText
          variant="meta"
          color="textSecondary"
          accessibilityLiveRegion="polite"
          style={styles.note}
        >
          {note}
        </AppText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  field: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.card,
    borderWidth: rule.hair,
    minHeight: layout.control,
    justifyContent: 'center',
  },
  input: {
    alignSelf: 'stretch',
    flexGrow: 1,
    fontFamily: fonts.body,
    fontSize: type.md,
    paddingVertical: 0,
    paddingHorizontal: space.sm,
  },
  note: {
    marginTop: space.xs,
  },
});

export default InlineField;
