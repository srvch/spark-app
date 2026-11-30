import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { Category } from '../config';

/** The colours of each kind of Spark, from light to strong. */
const PALETTE: Record<Category, { base: string; a: string; b: string }> = {
  fitness: { base: '#DDF3EA', a: '#2BB08A', b: '#0E8C6A' },
  study: { base: '#E3ECFA', a: '#4F7FC4', b: '#2D5CA0' },
  cowork: { base: '#FBEBD6', a: '#E09A3A', b: '#B66F1C' },
  hobby: { base: '#F9E1EA', a: '#D2578A', b: '#A23A69' },
  gaming: { base: '#E9E2F8', a: '#8664D6', b: '#5A3FAE' },
  volunteer: { base: '#DDF1EE', a: '#3FA595', b: '#247A6C' },
};

/**
 * A drawn illustration for a Spark: a soft shape pattern in the Spark's colours.
 * It fills the header band of a Spark card, behind the time and the category picture.
 */
export function SparkArt({ category, style }: { category: Category; style?: ViewStyle }) {
  const p = PALETTE[category];
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 300 70" preserveAspectRatio="xMidYMid slice">
        <Rect x="0" y="0" width="300" height="70" fill={p.base} />
        {category === 'fitness' && (
          <G>
            <Path d="M-10 48 C 30 28, 60 62, 100 44 S 170 28, 210 46 S 280 62, 320 40 L320 80 L-10 80 Z" fill={p.a} opacity={0.45} />
            <Path d="M-10 56 C 40 40, 70 70, 120 56 S 200 42, 240 58 S 300 70, 320 56 L320 80 L-10 80 Z" fill={p.b} opacity={0.35} />
            <Circle cx="252" cy="18" r="10" fill={p.b} opacity={0.4} />
          </G>
        )}
        {category === 'gaming' && (
          <G>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Rect key={`g${i}`} x={18 + i * 22} y={14 + (i % 2) * 14} width="14" height="14" rx="3" fill={i % 3 === 0 ? p.b : p.a} opacity={0.35 + (i % 3) * 0.15} />
            ))}
            <Path d="M250 22 L266 38 L250 54 L234 38 Z" fill={p.b} opacity={0.45} />
          </G>
        )}
        {category === 'cowork' && (
          <G>
            <Rect x="0" y="52" width="300" height="18" fill={p.a} opacity={0.25} />
            {[0, 1, 2, 3, 4].map((i) => (
              <Rect key={`c${i}`} x={28 + i * 56} y={30} width="34" height="22" rx="4" fill={p.a} opacity={0.4} />
            ))}
            <Circle cx="265" cy="16" r="7" fill={p.b} opacity={0.4} />
          </G>
        )}
        {category === 'hobby' && (
          <G>
            {[18, 32, 46, 60].map((r) => (
              <Circle key={`h${r}`} cx="250" cy="35" r={r} fill="none" stroke={p.a} strokeWidth="3" opacity={0.45} />
            ))}
            <Circle cx="40" cy="20" r="8" fill={p.b} opacity={0.35} />
            <Circle cx="70" cy="50" r="5" fill={p.a} opacity={0.5} />
          </G>
        )}
        {category === 'study' && (
          <G>
            <Rect x="30" y="34" width="150" height="10" rx="3" fill={p.a} opacity={0.45} transform="rotate(-6 100 39)" />
            <Rect x="36" y="22" width="150" height="10" rx="3" fill={p.b} opacity={0.4} transform="rotate(-6 100 27)" />
            <Rect x="60" y="48" width="120" height="8" rx="3" fill={p.a} opacity={0.35} transform="rotate(-6 120 52)" />
            <Circle cx="262" cy="22" r="14" fill={p.b} opacity={0.3} />
          </G>
        )}
        {category === 'volunteer' && (
          <G>
            <Circle cx="252" cy="20" r="12" fill={p.a} opacity={0.5} />
            <Ellipse cx="60" cy="44" rx="26" ry="11" fill={p.a} opacity={0.4} transform="rotate(-25 60 44)" />
            <Ellipse cx="100" cy="30" rx="22" ry="9" fill={p.b} opacity={0.35} transform="rotate(20 100 30)" />
            <Ellipse cx="170" cy="50" rx="24" ry="10" fill={p.a} opacity={0.3} transform="rotate(-15 170 50)" />
          </G>
        )}
      </Svg>
    </View>
  );
}
