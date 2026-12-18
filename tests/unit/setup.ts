import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
});

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname?: string };
    children?: React.ReactNode;
    [key: string]: unknown;
  }) => {
    const resolvedHref = typeof href === 'string' ? href : href?.pathname ?? '#';
    return React.createElement('a', { href: resolvedHref, ...rest }, children);
  },
}));

vi.mock('next/image', () => ({
  default: ({
    src,
    alt = '',
    priority: _priority,
    fill: _fill,
    unoptimized: _unoptimized,
    ...rest
  }: {
    src: string;
    alt?: string;
    priority?: boolean;
    fill?: boolean;
    unoptimized?: boolean;
    [key: string]: unknown;
  }) => React.createElement('img', { src, alt, ...rest }),
}));

if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}
