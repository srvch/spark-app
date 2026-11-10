import { useEffect } from 'react';
import { Badge, Button, Icon } from '../../design';
import { startLabel, type SparkSummary } from '../../format';
import { categoryMeta } from '../../lib/categories';

export function PinPreview({ spark, onOpen, onClose }: { spark: SparkSummary; onOpen: (id: string) => void; onClose: () => void }) {
  const meta = categoryMeta(spark.category);
  const when = startLabel(spark.startsAt, spark.endsAt);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside className="sp-preview" aria-label={`Preview: ${spark.title}`}>
      <div className="sp-preview__top">
        <span className="sp-eyebrow">
          <Icon name={meta.icon} size={13} /> {meta.label}
        </span>
        <button type="button" className="sp-preview__close" aria-label="Close preview" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <strong className="sp-preview__title">{spark.title}</strong>
      <p className="sp-preview__meta">
        {spark.areaLabel} · {when.text}
      </p>
      <div className="sp-preview__foot">
        <Badge tone="muted">{`${spark.joinedCount} of ${spark.capacity} joined`}</Badge>
        <Button size="sm" onClick={() => onOpen(spark.id)}>
          View details
        </Button>
      </div>
    </aside>
  );
}
