import { Link } from 'react-router-dom';
import { CATEGORY_LABELS, formatDistance, formatStart, type SparkSummary } from '../format';

export function SparkCard({ spark }: { spark: SparkSummary }) {
  const full = spark.joinedCount >= spark.capacity;
  return (
    <Link className="card" to={`/sparks/${spark.id}`}>
      <div className="row">
        <span className="chip">{CATEGORY_LABELS[spark.category] ?? spark.category}</span>
        <span className="muted">{formatStart(spark.startsAt)}</span>
      </div>
      <strong>{spark.title}</strong>
      <div className="muted">
        {spark.areaLabel} · <span>{formatDistance(spark.distanceM)}</span>
      </div>
      <div className="muted">
        <span>{spark.joinedCount}/{spark.capacity} joined</span>
        {full && ' · Full'}
        {spark.joinMode === 'approval' && ' · Host approval'}
      </div>
    </Link>
  );
}
