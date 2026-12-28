import React from 'react';

/** Optik formda işaretlenmiş bir şık: uygulamanın tekrar eden işareti */
const Wordmark: React.FC = () => (
  <span className="wordmark">
    <span className="wordmark-bubble" aria-hidden="true">V</span>
    VocabMaster
  </span>
);

export default Wordmark;
