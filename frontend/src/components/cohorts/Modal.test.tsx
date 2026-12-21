import { describe, expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Modal from './Modal';

describe('fix: Modal on small screens', () => {
  test('a tall dialog scrolls instead of being cut off', () => {
    const html = renderToStaticMarkup(<Modal title="T" onClose={() => {}}><p>body</p></Modal>);
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('max-h-');
  });
});
