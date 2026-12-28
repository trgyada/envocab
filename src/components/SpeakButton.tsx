import React from 'react';
import { Volume2 } from 'lucide-react';
import type { AppLanguageCode } from '../utils/languages';
import { speakText } from '../utils/speech';

const SpeakButton: React.FC<{ text: string; language: AppLanguageCode; label?: string }> = ({
  text, language, label = 'Sesli oku',
}) => (
  <button type="button" className="icon-btn" onClick={() => speakText(text, language)} aria-label={label} title={label}>
    <Volume2 size={19} aria-hidden="true" />
  </button>
);

export default SpeakButton;
