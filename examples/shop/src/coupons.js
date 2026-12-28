const coupons = {
  SPRING: { percent: 20, expires: new Date('2027-03-14T09:00:00+01:00') },
};

export function discount(price, code) {
  const coupon = coupons[code];
  if (!coupon || new Date() >= coupon.expires) return price;
  return price * (1 - coupon.percent / 100);
}
