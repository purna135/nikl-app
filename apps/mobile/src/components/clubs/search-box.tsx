import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon, ICONS } from '@/components/icon';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Explore's search field: a search icon, the text box and a clear button once there is text. */
export function SearchBox({
  value,
  onChangeText,
  placeholder,
  label,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  /** Read out by screen readers. */
  label: string;
}) {
  const t = useNiklTheme();
  return (
    <View style={[styles.box, { backgroundColor: t.surface2 }]}>
      <View style={styles.icon}>
        <Icon name={ICONS.search} size={20} color={t.muted} />
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        style={[styles.input, { color: t.ink }]}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={label}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clear}>
          <Icon name={ICONS.close} size={20} color={t.muted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md },
  icon: { paddingLeft: space.md },
  input: { flex: 1, minHeight: touchTarget, paddingHorizontal: space.sm, fontSize: fontSize.lg },
  clear: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
});
