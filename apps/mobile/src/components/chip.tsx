import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const CHIP_HEIGHT = 38;
const slop = (touchTarget - CHIP_HEIGHT) / 2 + 1;

/** A toggleable filter pill. Selected chips are solid ink; the rest sit quietly on surface2. */
export function FilterChip({
  label,
  emoji,
  selected,
  onPress,
  accessibilityLabel,
  trailingIcon,
}: {
  label: string;
  emoji?: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  /** E.g. a small chevron when the chip opens a menu. */
  trailingIcon?: IconName;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: slop, bottom: slop }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.chip, { backgroundColor: selected ? t.ink : t.surface2, opacity: pressed ? 0.8 : 1 }]}>
      <Text style={[styles.text, { color: selected ? t.app : t.ink }]}>{emoji ? `${emoji} ${label}` : label}</Text>
      {trailingIcon && <Icon name={trailingIcon} size={15} color={selected ? t.app : t.ink} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: CHIP_HEIGHT, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  text: { fontSize: fontSize.md, fontWeight: '600' },
});

/**
 * A full-width row of choices in one soft track (Home's quick filters): each choice takes an equal
 * share of the width, the chosen one sits in solid ink.
 */
export function SegmentedFilter<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  accessibilityLabel?: string;
}) {
  const t = useNiklTheme();
  return (
    <View style={[segment.track, { backgroundColor: t.surface2 }]} accessibilityRole="tablist" accessibilityLabel={accessibilityLabel}>
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            style={({ pressed }) => [segment.item, selected && { backgroundColor: t.ink }, { opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[segment.text, { color: selected ? t.app : t.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const segment = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, borderRadius: radius.pill, gap: 2 },
  item: { flex: 1, minHeight: CHIP_HEIGHT - 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
  text: { fontSize: fontSize.md, fontWeight: '600' },
});
