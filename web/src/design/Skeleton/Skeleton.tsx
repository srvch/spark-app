import type { CSSProperties } from 'react';
import './Skeleton.css';

export function Skeleton({
  width = '100%',
  height = 16,
  radius = 8,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
}) {
  const style: CSSProperties = { width, height, borderRadius: radius };
  return <div className="sp-skel" style={style} aria-hidden="true" />;
}
