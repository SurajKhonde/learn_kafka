export const START_BALANCE = 10000;
export const MIN_STAKE = 100;
export const EXPIRY_MS = 60000;
export const PAYOUT_PERCENT = 80;
export const MAX_QUOTE_AGE = 5000;
export const EXIT_WINDOW_MS = 5000;
export const EXIT_GRACE_MS = 3000;
export const REFUND_AFTER_MS = 30000;
export function stakeCents(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw Error('Enter a valid USD amount with up to two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (cents < MIN_STAKE) throw Error('Minimum trade is $1.00.');
  if (cents > 1000000000) throw Error('Stake is too large.');
  return cents;
}
export function validPrice(value) {
  return typeof value === 'string' && /^\d{1,20}(\.\d{1,18})?$/.test(value) && /[1-9]/.test(value);
}
function scaledPrice(value) {
  if (!validPrice(value)) throw Error('Invalid price');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, '0'));
}
export function outcome(direction, entry, exit, stake) {
  if (!['BUY','SELL'].includes(direction) || !Number.isSafeInteger(stake) || stake < MIN_STAKE) throw Error('Invalid trade');
  if (exit == null) return {status:'VOID',creditCents:stake,pnlCents:0};
  const a = scaledPrice(entry), b = scaledPrice(exit);
  if (a === b) return {status:'DRAW',creditCents:stake,pnlCents:0};
  const won = direction === 'BUY' ? b > a : b < a;
  const profit = Math.floor(stake * PAYOUT_PERCENT / 100);
  return won ? {status:'WIN',creditCents:stake+profit,pnlCents:profit} : {status:'LOSS',creditCents:0,pnlCents:-stake};
}
