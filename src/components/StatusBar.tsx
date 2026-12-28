import React from 'react';
import type { WordStatus } from '../services/wordStats';

export const STATUS_LABELS: Record<WordStatus, string> = {
  known: 'Öğrenildi',
  learning: 'Çalışılıyor',
  struggling: 'Zorlanılan',
  unseen: 'Görülmedi',
};

const ORDER: WordStatus[] = ['known', 'learning', 'struggling', 'unseen'];

const StatusBar: React.FC<{ counts: Record<WordStatus, number>; legend?: boolean }> = ({ counts, legend }) => {
  const total = ORDER.reduce((sum, status) => sum + counts[status], 0);
  const summary = ORDER.map((status) => `${STATUS_LABELS[status]}: ${counts[status]}`).join(', ');
  return (
    <div className="status">
      <div className="status-bar" role="img" aria-label={summary}>
        {total > 0 &&
          ORDER.filter((status) => counts[status] > 0).map((status) => (
            <span
              key={status}
              className={`status-part is-${status}`}
              style={{ flexGrow: counts[status] }}
              title={`${STATUS_LABELS[status]}: ${counts[status]} kelime`}
            />
          ))}
      </div>
      {legend && (
        <dl className="status-legend">
          {ORDER.map((status) => (
            <div key={status}>
              <dt><span className={`status-dot is-${status}`} aria-hidden="true" />{STATUS_LABELS[status]}</dt>
              <dd>{counts[status]}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

export default StatusBar;
