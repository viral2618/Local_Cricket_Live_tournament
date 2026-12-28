import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  detectLowEndPerf,
  isLowEndPerf,
  isConstrainedNetwork,
  getAdaptivePollMs,
} from '@/lib/perf';

function setNavProps(props: {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  userAgent?: string;
  connection?: { saveData?: boolean; effectiveType?: string } | undefined;
}) {
  Object.defineProperty(navigator, 'deviceMemory', {
    value: props.deviceMemory,
    configurable: true,
  });
  Object.defineProperty(navigator, 'hardwareConcurrency', {
    value: props.hardwareConcurrency,
    configurable: true,
  });
  Object.defineProperty(navigator, 'userAgent', {
    value: props.userAgent ?? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    configurable: true,
  });
  Object.defineProperty(navigator, 'connection', {
    value: props.connection,
    configurable: true,
  });
}

describe('hardware-gated low-end performance tier', () => {
  const origMatchMedia = window.matchMedia;

  beforeEach(() => {
    delete document.documentElement.dataset.perf;
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });

  afterEach(() => {
    delete document.documentElement.dataset.perf;
    window.matchMedia = origMatchMedia;
  });

  it('keeps capable iPhones (deviceMemory undefined, 4+ cores) in high tier', () => {
    setNavProps({
      deviceMemory: undefined,
      hardwareConcurrency: 4,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      connection: undefined,
    });
    expect(detectLowEndPerf()).toBe(false);
    expect(isLowEndPerf()).toBe(false);
    expect(getAdaptivePollMs(250, 420)).toBe(250);
  });

  it('keeps flagship Android and Desktop devices (>4GB RAM, >4 cores) in high tier', () => {
    setNavProps({
      deviceMemory: 8,
      hardwareConcurrency: 8,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
      connection: { saveData: false, effectiveType: '4g' },
    });
    expect(detectLowEndPerf()).toBe(false);
    expect(isConstrainedNetwork()).toBe(false);
    expect(getAdaptivePollMs(300, 450)).toBe(300);
  });

  it('targets 3-4GB budget devices and <=4 core Androids as low-end', () => {
    setNavProps({
      deviceMemory: 4,
      hardwareConcurrency: 8,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Redmi)',
    });
    expect(detectLowEndPerf()).toBe(true);
    expect(getAdaptivePollMs(250, 420)).toBe(420);

    setNavProps({
      deviceMemory: undefined,
      hardwareConcurrency: 4,
      userAgent: 'Mozilla/5.0 (Linux; Android 12; Moto G)',
    });
    expect(detectLowEndPerf()).toBe(true);
  });

  it('targets Save-Data and 2G/3G networks as low-end constrained networks', () => {
    setNavProps({
      deviceMemory: 8,
      hardwareConcurrency: 8,
      connection: { saveData: true, effectiveType: '4g' },
    });
    expect(isConstrainedNetwork()).toBe(true);
    expect(detectLowEndPerf()).toBe(true);

    setNavProps({
      deviceMemory: 8,
      hardwareConcurrency: 8,
      connection: { saveData: false, effectiveType: '3g' },
    });
    expect(isConstrainedNetwork()).toBe(true);
    expect(detectLowEndPerf()).toBe(true);
  });

  it('respects pre-paint html[data-perf] override when set', () => {
    setNavProps({ deviceMemory: 8, hardwareConcurrency: 8 });
    document.documentElement.dataset.perf = 'low';
    expect(isLowEndPerf()).toBe(true);
    document.documentElement.dataset.perf = 'high';
    expect(isLowEndPerf()).toBe(false);
  });
});
