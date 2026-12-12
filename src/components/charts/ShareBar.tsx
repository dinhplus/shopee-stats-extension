import './charts.css';

interface Props {
  /** 0–1: this year's spending relative to the largest year. */
  share: number;
  label: string;
}

/** Thin meter: same-hue track, fully rounded ends, no text (the row beside it carries the figures). */
export function ShareBar({ share, label }: Props) {
  const percent = Math.round(Math.min(1, Math.max(0, share)) * 100);
  return (
    <div className="share-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
      {percent > 0 && <div className="share-bar-fill" style={{ width: `${percent}%` }} />}
    </div>
  );
}
