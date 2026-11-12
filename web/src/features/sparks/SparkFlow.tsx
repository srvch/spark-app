import { useReducedMotion } from 'motion/react';
import { CATEGORY_IMAGE } from '../../lib/categories';
import './sparkFlow.css';

/** A looping picture of how Sparks work: people join one Spark, and it goes out to the categories. Decorative. */
const VIEW_H = 150;
const IN_Y = [34, 62, 90, 118];
const OUT_Y = [48, 76, 104];
const HUB = { x: 180, y: 76 };

const inPath = (y: number) => `M 34 ${y} C 110 ${y}, 118 ${HUB.y}, 150 ${HUB.y}`;
const outPath = (y: number) => `M 210 ${HUB.y} C 240 ${HUB.y}, 250 ${y}, 290 ${y}`;

export function SparkFlow() {
  const reduce = useReducedMotion();
  const cats = ['study', 'fitness', 'cowork'] as const;
  return (
    <figure className="sp-flow">
      <div className="sp-flow__stage">
        <svg viewBox={`0 0 320 ${VIEW_H}`} role="img" aria-label="People join a Spark, and it reaches several categories">
          {IN_Y.map((y) => (
            <path key={`in-${y}`} d={inPath(y)} className="sp-flow__line" />
          ))}
          {OUT_Y.map((y) => (
            <path key={`out-${y}`} d={outPath(y)} className="sp-flow__line" />
          ))}
          {!reduce &&
            IN_Y.map((y, i) => (
              <circle key={`dot-in-${y}`} r="3.5" className="sp-flow__dot">
                <animateMotion dur="2.8s" repeatCount="indefinite" begin={`${i * 0.7}s`} path={inPath(y)} />
              </circle>
            ))}
          {!reduce &&
            OUT_Y.map((y, i) => (
              <circle key={`dot-out-${y}`} r="3" className="sp-flow__dot sp-flow__dot--out">
                <animateMotion dur="2.4s" repeatCount="indefinite" begin={`${1.4 + i * 0.6}s`} path={outPath(y)} />
              </circle>
            ))}
          <circle cx={HUB.x} cy={HUB.y} r="22" className="sp-flow__ring">
            {!reduce && (
              <>
                <animate attributeName="r" values="22;34;22" dur="2.4s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.7;0;0.7" dur="2.4s" repeatCount="indefinite" />
              </>
            )}
          </circle>
          <rect x={HUB.x - 26} y={HUB.y - 26} width="52" height="52" rx="16" className="sp-flow__hub" />
          <path d={`M ${HUB.x} ${HUB.y - 10} L ${HUB.x + 3} ${HUB.y - 3} L ${HUB.x + 10} ${HUB.y} L ${HUB.x + 3} ${HUB.y + 3} L ${HUB.x} ${HUB.y + 10} L ${HUB.x - 3} ${HUB.y + 3} L ${HUB.x - 10} ${HUB.y} L ${HUB.x - 3} ${HUB.y - 3} Z`} className="sp-flow__spark" />
        </svg>
        <span className="sp-flow__label sp-flow__label--in">Join</span>
        <span className="sp-flow__label sp-flow__label--hub">Spark</span>
        {OUT_Y.map((y, i) => (
          <img
            key={cats[i]}
            className="sp-flow__cat"
            src={CATEGORY_IMAGE[cats[i]]}
            alt=""
            style={{ top: `${(y / VIEW_H) * 100}%` }}
          />
        ))}
      </div>
      <figcaption>Join a Spark and it comes alive</figcaption>
    </figure>
  );
}
