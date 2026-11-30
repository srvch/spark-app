import type { ElementRef, Ref } from 'react';
import { Image, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SparkArt } from './SparkArt';
import type { Category } from '../config';
import { CATEGORY_LABEL } from '../config';

// The card keeps one fixed look (dark, with mint) in both app themes, so it always looks the same when shared.
const INK = '#0E1714';
const MINT = '#2BB08A';
const SOFT = '#C5D0CA';
const MUTED = '#9AA8A1';

export const CARD_WIDTH = 300;
export const CARD_HEIGHT = 500;

export interface ShareCardProps {
  title: string;
  category: Category;
  when: string;
  area: string;
  hostName: string | null;
  spotsLeft: number;
  /** The link the QR code opens. It is not printed on the picture; the QR code carries it. */
  link: string;
  /** The QR code image (a data URL) for the link. */
  qr: string | null;
  viewRef?: Ref<ElementRef<typeof View>>;
  style?: ViewStyle;
}

/**
 * The picture people share: the Spark's title, when and where, who hosts it, and how many spots are left.
 * It is rendered on screen and captured to a PNG, so keep it self-contained (no interaction, no fonts beyond the system ones).
 */
export function SparkShareCard({ title, category, when, area, hostName, spotsLeft, qr, viewRef, style }: ShareCardProps) {
  return (
    <View ref={viewRef} collapsable={false} style={[styles.card, style]}>
      <View style={styles.art}>
        <SparkArt category={category} style={{ borderRadius: 0 }} />
        <View style={styles.pill}>
          <Text style={styles.pillText}>{CATEGORY_LABEL[category]}</Text>
        </View>
      </View>

      <View style={styles.body}>
        <Text style={styles.kicker}>SPARK</Text>
        <Text style={styles.title} numberOfLines={3}>{title}</Text>

        <View style={styles.facts}>
          <View style={styles.fact}>
            <Ionicons name="time-outline" size={16} color={MINT} />
            <Text style={styles.factText}>{when}</Text>
          </View>
          <View style={styles.fact}>
            <Ionicons name="location-outline" size={16} color={MINT} />
            <Text style={styles.factText}>{area}</Text>
          </View>
          <View style={styles.fact}>
            <Ionicons name="person-outline" size={16} color={MINT} />
            <Text style={styles.factText}>{hostName ? `Hosted by ${hostName}` : 'Hosted on Spark'}</Text>
          </View>
        </View>

        <View style={styles.spots}>
          <Text style={styles.spotsText}>{spotsLeft > 0 ? `${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left` : 'Full, but you can join the waitlist'}</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.footerText}>
          <Text style={styles.footerLead}>Come along</Text>
          <Text style={styles.footerHint}>Scan to see the Spark and join</Text>
        </View>
        {qr ? <Image source={{ uri: qr }} style={styles.qr} accessibilityLabel="QR code to open this Spark" /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH, height: CARD_HEIGHT, backgroundColor: INK, borderRadius: 24, overflow: 'hidden' },
  art: { height: 170, backgroundColor: '#1E2B26' },
  pill: { position: 'absolute', left: 16, top: 16, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(14,23,20,0.72)' },
  pillText: { fontSize: 12, fontWeight: '700', color: MINT },
  body: { flex: 1, paddingHorizontal: 20, paddingTop: 18 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.6, color: MINT },
  title: { marginTop: 6, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, lineHeight: 32, color: '#F4F6F3' },
  facts: { marginTop: 16, gap: 10 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  factText: { flex: 1, fontSize: 14, fontWeight: '500', color: SOFT },
  spots: { marginTop: 18, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#18302A' },
  spotsText: { fontSize: 13, fontWeight: '700', color: MINT },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#243029' },
  footerText: { flex: 1 },
  footerLead: { fontSize: 15, fontWeight: '800', color: '#F4F6F3' },
  footerHint: { marginTop: 3, fontSize: 12, color: MUTED },
  qr: { width: 72, height: 72, borderRadius: 8, backgroundColor: '#FFFFFF' },
});
