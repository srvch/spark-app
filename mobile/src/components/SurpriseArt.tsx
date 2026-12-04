import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/**
 * Decorative background for the "Surprise me" banner: a green gradient with confetti, sparkles and a gift box.
 * Drawn in its own green in both themes, so the white text on it always reads.
 */
export function SurpriseArt() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="surpriseBg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#0E8C6A" />
          <Stop offset="1" stopColor="#16A67E" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="360" height="120" fill="url(#surpriseBg)" />
      <Circle cx="335" cy="8" r="62" fill="#FFFFFF" opacity={0.08} />
      <Circle cx="18" cy="122" r="52" fill="#FFFFFF" opacity={0.06} />

      {/* Confetti, kept to the top and bottom edges so it stays clear of the text */}
      <Rect x="150" y="6" width="6" height="12" rx="1" fill="#F7C948" transform="rotate(20 153 12)" />
      <Circle cx="222" cy="106" r="4" fill="#E0643A" />
      <Rect x="262" y="4" width="5" height="10" rx="1" fill="#FFFFFF" opacity={0.7} transform="rotate(-25 264 9)" />
      <Circle cx="150" cy="110" r="3.5" fill="#F7C948" />
      <Rect x="300" y="108" width="7" height="7" rx="1" fill="#E0643A" transform="rotate(35 303 111)" />
      <Circle cx="236" cy="12" r="2.5" fill="#FFFFFF" opacity={0.8} />
      <Circle cx="342" cy="14" r="3" fill="#FFFFFF" opacity={0.7} />

      {/* Sparkles, placed at the edges away from the text */}
      <Path d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2 Z" fill="#FFFFFF" transform="translate(190 10)" />
      <Path d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5 Z" fill="#F7C948" transform="translate(22 108)" />
      <Path d="M0 -5 L1.2 -1.2 L5 0 L1.2 1.2 L0 5 L-1.2 1.2 L-5 0 L-1.2 -1.2 Z" fill="#FFFFFF" transform="translate(348 108)" />

      {/* Gift box at the right edge, behind the button */}
      <G transform="translate(326 66)">
        <Rect x="-18" y="-4" width="36" height="30" rx="3" fill="#F7C948" />
        <Rect x="-22" y="-13" width="44" height="11" rx="3" fill="#FFD86B" />
        <Rect x="-2.5" y="-13" width="5" height="41" fill="#E0643A" />
        <Circle cx="-6" cy="-20" r="6" fill="#E0643A" />
        <Circle cx="6" cy="-20" r="6" fill="#E0643A" />
      </G>
    </Svg>
  );
}
