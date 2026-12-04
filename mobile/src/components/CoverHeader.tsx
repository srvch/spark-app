import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, space, themedStyles } from '../theme';

/** A simple hand-drawn style doodle, shown until the host picks a cover photo. */
function CoverDoodle() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 132" preserveAspectRatio="xMidYMid slice">
      <Rect x="0" y="0" width="360" height="132" fill={colors.primarySoft} />
      <Circle cx="64" cy="46" r="18" fill="#F7C948" />
      <Path d="M64 14 V22 M64 70 V78 M32 46 H40 M88 46 H96 M41 23 L47 29 M81 63 L87 69 M87 23 L81 29 M47 63 L41 69" stroke="#F7C948" strokeWidth={2.5} strokeLinecap="round" />
      <Path d="M0 118 L70 70 L120 104 L172 66 L232 110 L292 76 L360 116 V132 H0 Z" fill="#CFEBDD" />
      <Path d="M28 102 C 92 30, 150 118, 226 52 S 316 22, 334 46" stroke={colors.primary} strokeWidth={2} strokeDasharray="6 6" strokeLinecap="round" fill="none" />
      <Polygon points="318,38 346,26 334,58 326,46" fill={colors.ink} />
      <Path d="M180 22 l6 13 l14 2 l-10 10 l3 14 l-13 -7 l-13 7 l3 -14 l-10 -10 l14 -2 z" fill="#F7C948" stroke={colors.ink} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M246 18 q6 -8 12 0 t12 0 t12 0" stroke="#E0643A" strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** The cover at the top of the New Spark screen: a doodle until a photo is picked, with a pencil to change it. */
export function CoverHeader({ cover, onEdit }: { cover: string | null; onEdit: () => void }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.frame}>
        {cover ? (
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <CoverDoodle />
          </View>
        )}
      </View>
      <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={cover ? 'Change cover picture' : 'Choose cover picture'} hitSlop={8} style={styles.pencil}>
        <Ionicons name="pencil" size={18} color={colors.ink} />
      </Pressable>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { height: 132 },
  frame: { flex: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.primarySoft },
  pencil: { position: 'absolute', right: space.md, bottom: space.md, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
}));
