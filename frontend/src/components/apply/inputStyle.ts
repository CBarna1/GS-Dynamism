/** Orange focus ring used by the public application form. */
import type React from 'react';

export const inputFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  e.target.style.borderColor = '#FF9148';
  e.target.style.boxShadow = '0 0 0 3px rgba(255, 145, 72, 0.15)';
};
export const inputBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  e.target.style.borderColor = '#d1d5db';
  e.target.style.boxShadow = 'none';
};
export const inputClass = 'w-full px-4 py-3 border border-gray-300 rounded-lg outline-none transition text-gray-800 placeholder-gray-400';
