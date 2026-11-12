import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Badge, CapacityBar } from '../../design';
import { formatDistance, startLabel, type SparkSummary } from '../../format';
import { CATEGORY_IMAGE, categoryMeta } from '../../lib/categories';

const STATUS_LABEL = { host: 'Hosting', joined: 'Joined', requested: 'Requested' } as const;

/** One Spark as a cover card: the category colour on top with its icon and start time, then the details. */
export function SparkRow({ spark, index, selected = false, onHover }: { spark: SparkSummary; index: number; selected?: boolean; onHover?: (id: string | null) => void }) {
  const meta = categoryMeta(spark.category);
  const when = startLabel(spark.startsAt, spark.endsAt);
  const full = spark.joinedCount >= spark.capacity;
  return (
    <li
      className="sp-row"
      onMouseEnter={() => onHover?.(spark.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(spark.id)}
      onBlur={() => onHover?.(null)}
      style={{ '--i': index, '--cat': `var(${meta.cssVar})` } as CSSProperties}>
      <Link to={`/sparks/${spark.id}`} className="sp-card" aria-current={selected ? 'true' : undefined}>
        <span className="sp-card__cover">
          <span className="sp-card__icon" aria-hidden="true">
            <img src={CATEGORY_IMAGE[spark.category as keyof typeof CATEGORY_IMAGE]} alt="" width={40} height={40} />
          </span>
          {when.tone === 'muted' ? (
            <span className="sp-card__when sp-card__when--muted">{when.text}</span>
          ) : (
            <span className={`sp-card__when${when.tone === 'live' ? ' sp-card__when--live' : ''}`}>{when.text}</span>
          )}
        </span>
        <span className="sp-card__body">
          <strong className="sp-card__title">{spark.title}</strong>
          <span className="sp-card__meta">{`${spark.areaLabel} · ${spark.myStatus ? STATUS_LABEL[spark.myStatus] : formatDistance(spark.distanceM ?? 0)}`}</span>
          <span className="sp-card__foot">
            {full ? <Badge tone="muted">Full</Badge> : <CapacityBar joined={spark.joinedCount} capacity={spark.capacity} compact showLabel={false} />}
            <span className="sp-card__count">{`${spark.joinedCount} of ${spark.capacity}`}</span>
            {spark.joinMode === 'approval' && !full && <span className="sp-card__chip">Host approval</span>}
          </span>
        </span>
      </Link>
    </li>
  );
}
