import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceInput, leaveInput } from '../src/validators/index.js';

test('attendance input accepts a complete attendance register', () => {
  const parsed = attendanceInput.safeParse({
    classId: '11111111-1111-4111-8111-111111111111', sectionId: '22222222-2222-4222-8222-222222222222',
    subjectId: '33333333-3333-4333-8333-333333333333', heldOn: '2026-08-23', topic: 'Quadratic equations',
    records: [{ studentId: '44444444-4444-4444-8444-444444444444', status: 'present' }]
  });
  assert.equal(parsed.success, true);
});

test('attendance input rejects an empty register and invalid dates', () => {
  const parsed = attendanceInput.safeParse({
    classId: '11111111-1111-4111-8111-111111111111', sectionId: '22222222-2222-4222-8222-222222222222',
    subjectId: '33333333-3333-4333-8333-333333333333', heldOn: '23/08/2026', topic: 'Algebra', records: []
  });
  assert.equal(parsed.success, false);
});

test('leave input prevents an end date before the start date', () => {
  const parsed = leaveInput.safeParse({ startsOn: '2026-09-04', endsOn: '2026-09-03', reason: 'Medical appointment' });
  assert.equal(parsed.success, false);
});
