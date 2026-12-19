export const sports = ['Флорбол', 'Доджбол', 'Панна-футбол', 'Регбі-5', 'Загальна фізична підготовка', 'Маяк Family'];
export function approvedAs(user, role) {
  return user?.status === 'approved' && user?.approvedRole === role;
}
export function cleanText(value, max, required = true) {
  if (typeof value !== 'string') return required ? null : '';
  const text = value.trim();
  return text.length > max || (required && !text) ? null : text;
}
export function groupInput(data) {
  const name = cleanText(data?.name, 100);
  const description = cleanText(data?.description ?? '', 500, false);
  if (!name || description === null || !sports.includes(data?.sport)) return null;
  return { name, description, sport: data.sport };
}
