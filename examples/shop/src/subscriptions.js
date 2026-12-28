export function subscribe(customer) {
  const start = new Date();
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  return { customer, start, end };
}
