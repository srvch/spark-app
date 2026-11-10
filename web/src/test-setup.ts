import '@testing-library/jest-dom/vitest';
import { setViewport } from './test/matchMedia';

setViewport({ width: 1280, scheme: 'light', reducedMotion: false });
