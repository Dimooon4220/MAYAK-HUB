# MAYAK HUB

Клубна платформа для тренерів, гравців і батьків.

## Локальний запуск

Потрібен Node.js 20 або новіший. Створіть локальний файл конфігурації Firebase, скопіювавши `public/firebase-config.js` у `public/firebase-config.local.js` та заповнивши параметри вебзастосунку Firebase. Або задайте змінну FIREBASE_WEB_API_KEY та виконайте `node scripts/configure-firebase.mjs`.

```sh
npm test
npm start
```

Відкрийте http://127.0.0.1:3000.

## Firebase Hosting

```sh
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
```

Правила Firestore збережено у `firestore.rules`. Публікуйте їх окремо після перевірки доступів.

## Фото клубу

Для додавання командного фото виконайте `node scripts/prepare-club-photo.mjs шлях_до_фото`. Підтримуються JPG, PNG і WebP.
