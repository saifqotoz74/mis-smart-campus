import { test, expect } from 'vitest';
import { navFor } from '../src/lib/nav.js';
test('menus match roles', () => {
  expect(navFor('parent').map((n) => n[0])).toEqual(['portal', 'chat', 'lms', 'account']);
  expect(navFor('student').some((n) => n[0] === 'hr')).toBe(false);
  expect(navFor('super_admin').some((n) => n[0] === 'hr')).toBe(true);
  expect(navFor('teacher').some((n) => n[0] === 'teacher')).toBe(true);
  expect(navFor('parent').some((n) => n[0] === 'students')).toBe(false);
});
