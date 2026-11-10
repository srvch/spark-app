import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Badge, CapacityBar, Icon } from '../../design';
import { formatDistance, startLabel, type SparkSummary } from '../../format';
import { categoryMeta } from '../../lib/categories';

const STATUS_LABEL = { host: 'Hosting', joined: 'Joined', requested: 'Requested' } as const;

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
      <Link to={`/sparks/${spark.id}`} className="sp-row__link" aria-current={selected ? 'true' : undefined}>
        <span className="sp-row__icon">
          <Icon name={meta.icon} size={20} />
        </span>
        <span className="sp-row__main">
          <strong>{spark.title}</strong>
          <span className="sp-row__meta">{`${spark.areaLabel} · ${spark.myStatus ? STATUS_LABEL[spark.myStatus] : formatDistance(spark.distanceM ?? 0)}`}</span>
          {spark.joinMode === 'approval' && !full && <span className="sp-row__meta">Host approval</span>}
        </span>
        <span className="sp-row__side">
          {when.tone === 'muted' ? (
            <span className="sp-row__time">{when.text}</span>
          ) : (
            <Badge tone={when.tone === 'live' ? 'ok' : 'soon'}>{when.text}</Badge>
          )}
          {full ? <Badge tone="muted">Full</Badge> : <CapacityBar joined={spark.joinedCount} capacity={spark.capacity} compact showLabel={false} />}
        </span>
      </Link>
    </li>
  );
}
