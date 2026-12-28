import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discount } from '../src/coupons.js';
import { remindTomorrow } from '../src/reminders.js';
import { subscribe } from '../src/subscriptions.js';

test('a coupon gives a discount', () => {
  assert.equal(discount(50, 'SPRING'), 40, 'the SPRING coupon gives no discount');
});

test('a subscription ends in the month it started', () => {
  const { start, end } = subscribe('Ada');
  assert.equal(end.getMonth(), start.getMonth(), 'the subscription ends in the wrong month');
});

test('a reminder comes at the same time tomorrow', () => {
  const { asked, at } = remindTomorrow();
  assert.equal(at.getHours(), asked.getHours(), 'the reminder comes at the wrong hour');
});
