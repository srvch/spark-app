import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CATEGORIES, CATEGORY_LABEL, type Category } from '../config';
import { CATEGORY_IMAGE } from '../categoryImages';
import { colors, radius, space, themedStyles } from '../theme';

/** A grid of category tiles; tap to pick as many as you like. */
export function InterestPicker({ selected, onToggle }: { selected: Category[]; onToggle: (c: Category) => void }) {
  return (
    <View style={styles.grid}>
      {CATEGORIES.map((c) => {
        const on = selected.includes(c);
        return (
          <Pressable
            key={c}
            onPress={() => onToggle(c)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={CATEGORY_LABEL[c]}
            style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && styles.pressed]}
          >
            <Image source={CATEGORY_IMAGE[c]} style={styles.image} resizeMode="contain" />
            <Text style={[styles.label, on && styles.labelOn]}>{CATEGORY_LABEL[c]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '48%', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', paddingVertical: space.lg, gap: space.sm },
  tileOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.85 },
  image: { width: 44, height: 44 },
  label: { fontSize: 15, fontWeight: '700', color: colors.ink },
  labelOn: { color: colors.primary },
}));
