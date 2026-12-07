import test from 'node:test';
import assert from 'node:assert/strict';
import {stakeCents,outcome,validPrice,START_BALANCE,EXPIRY_MS} from '../src/paper-rules.js';
test('fixed demo terms',()=>{assert.equal(START_BALANCE,10000);assert.equal(EXPIRY_MS,60000);assert.equal(stakeCents('1'),100);assert.equal(stakeCents('1.23'),123);assert.equal(stakeCents('100'),10000);});
test('reject invalid amounts',()=>{for(const x of ['0.99','0','-1','1.001','1e3','NaN','',' 1',1])assert.throws(()=>stakeCents(x));});
test('BUY win and loss',()=>{assert.deepEqual(outcome('BUY','100','101',100),{status:'WIN',creditCents:180,pnlCents:80});assert.deepEqual(outcome('BUY','100','99',100),{status:'LOSS',creditCents:0,pnlCents:-100});});
test('SELL win and loss',()=>{assert.deepEqual(outcome('SELL','100','99',100),{status:'WIN',creditCents:180,pnlCents:80});assert.deepEqual(outcome('SELL','100','101',100),{status:'LOSS',creditCents:0,pnlCents:-100});});
test('equal price and missing exit refund',()=>{assert.deepEqual(outcome('SELL','1.234','1.2340',123),{status:'DRAW',creditCents:123,pnlCents:0});assert.deepEqual(outcome('BUY','1',null,100),{status:'VOID',creditCents:100,pnlCents:0});});
test('exact decimal comparison and round down fractional cent',()=>{assert.deepEqual(outcome('BUY','0.000000000000000001','0.000000000000000002',101),{status:'WIN',creditCents:181,pnlCents:80});assert.equal(validPrice('0'),false);assert.equal(validPrice('1e-8'),false);});
