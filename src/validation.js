export const roles = ['coach', 'player', 'parent'];
export function validateRegistration(data) {
  const errors = {};
  if (!roles.includes(data.role)) errors.role = 'Оберіть роль.';
  for (const key of ['firstName', 'lastName']) {
    if (!data[key]?.trim() || data[key].trim().length > 80) errors[key] = 'Введіть ім’я або прізвище до 80 символів.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || '')) errors.email = 'Введіть коректну електронну пошту.';
  if ((data.password || '').length < 8) errors.password = 'Пароль має містити щонайменше 8 символів.';
  if (data.password !== data.confirmPassword) errors.confirmPassword = 'Паролі не збігаються.';
  if (data.role !== 'player' && !/^\+?[\d\s()-]{9,20}$/.test(data.phone || '')) errors.phone = 'Введіть коректний номер телефону.';
  if (data.role === 'player') {
    const date = new Date(data.birthDate + 'T00:00:00Z');
    if (!data.birthDate || Number.isNaN(date.getTime()) || date > new Date() || date.getUTCFullYear() < 1900) errors.birthDate = 'Вкажіть коректну дату народження.';
    if (!data.groupName?.trim()) errors.groupName = 'Вкажіть тренувальну групу.';
  }
  if (data.role === 'parent' && !data.childName?.trim()) errors.childName = 'Вкажіть ім’я та прізвище дитини.';
  if (['parent', 'player'].includes(data.role) && !data.inviteCode?.trim()) errors.inviteCode = 'Введіть код запрошення.';
  if (!data.consent) errors.consent = 'Потрібна згода на обробку даних.';
  return errors;
}
export function profileFromRegistration(data) {
  const profile = {
    requestedRole: data.role, status: 'pending',
    firstName: data.firstName.trim(), lastName: data.lastName.trim(),
    email: data.email.trim().toLowerCase(), phone: (data.phone || '').trim(),
    consent: true, createdAt: new Date().toISOString()
  };
  if (data.role === 'player') {
    profile.birthDate = data.birthDate;
    profile.groupName = data.groupName.trim();
  }
  if (data.role === 'parent') profile.childName = data.childName.trim();
  // Invitation codes are submitted for review, never used to grant access.
  if (data.inviteCode?.trim()) profile.inviteCode = data.inviteCode.trim();
  return profile;
}
