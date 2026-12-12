import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today, rupees, toPaise, percent } from './client.js';
test('formats INR without floating point rounding', () => {
  assert.equal(rupees('123456.78'), '₹1,23,456.78');
  assert.equal(rupees('-0.09'), '−₹0.09');
  assert.equal(toPaise('0.10') + toPaise('0.20'), 30n);
});
test('computes chart ratio and handles zero budgets', () => {
  assert.equal(percent('80.33','100.00'),80.33);
  assert.equal(percent('0','0'),0);
  assert.equal(percent('120','100'),120);
});
test('uses local dates for month defaults', () => {
  assert.equal(today(new Date(2026,11,31,23,59)), '2026-12-31');
});
