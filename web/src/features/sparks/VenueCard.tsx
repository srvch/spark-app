import { Icon } from '../../design';

/** Locked until the viewer is the host or a joined member (the API omits the venue for everyone else). */
export function VenueCard({ venueText }: { venueText?: string }) {
  if (venueText) {
    return (
      <div className="sp-venue sp-venue--open" data-testid="venue">
        <Icon name="map-pin" size={18} />
        <div>
          <span className="sp-venue__label">Venue</span>
          <strong className="sp-venue__text">{venueText}</strong>
        </div>
      </div>
    );
  }
  return (
    <div className="sp-venue sp-venue--locked">
      <Icon name="lock" size={18} />
      <span>The exact venue is shared once you join.</span>
    </div>
  );
}
