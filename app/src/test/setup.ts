import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Global fetch mock — tests override per-test
globalThis.fetch = vi.fn();
