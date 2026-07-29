// Serverless-функция (формат Vercel / Netlify Functions).
// Токен и chat_id читаются из переменных окружения — они НИКОГДА
// не попадают в код, который отдаётся браузеру.
//
// Настройка на Vercel:
//   1. Положите этот файл в /api/send-form.js в корне проекта
//   2. В настройках проекта Vercel → Settings → Environment Variables добавьте:
//        TELEGRAM_BOT_TOKEN = 8152741112:AAFpN0ufClLvaUH7XJcHjkbjA9FQBNWWD1c
//        TELEGRAM_CHAT_ID   = 7656013105
//   3. Деплой. Клиент будет обращаться на /api/send-form — это тот же домен.
//
// Для Netlify: переименуйте файл в netlify/functions/send-form.js
// и адаптируйте под handler(event, context) — экспорт отличается,
// но логика ниже (валидация, экранирование, запрос к Telegram) та же.

function escapeMarkdown(text) {
  // Экранируем спецсимволы Telegram MarkdownV2, чтобы пользовательский
  // ввод не мог сломать форматирование или подменить смысл сообщения
  return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, '\\$&');
}

function isValidPhone(phone) {
  // Достаточно мягкая проверка: цифры, +, скобки, пробелы, дефисы, 7-20 символов
  return /^[+\d][\d\s()\-]{6,19}$/.test(phone.trim());
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { name, phone, problem, website } = req.body || {};

  // Honeypot: если это поле заполнено — запрос почти наверняка от бота
  if (website) {
    return res.status(200).json({ ok: true }); // отвечаем "успехом", чтобы не палить защиту
  }

  if (!name || !phone || !name.trim() || !phone.trim()) {
    return res.status(400).json({ error: 'Укажите имя и телефон' });
  }
  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'Некорректный номер телефона' });
  }
  if (name.length > 100 || phone.length > 30 || (problem && problem.length > 1000)) {
    return res.status(400).json({ error: 'Слишком длинное значение поля' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.error('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не заданы в переменных окружения');
    return res.status(500).json({ error: 'Сервер не настроен' });
  }

  const timestamp = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });

  const message = [
    '*Новая заявка с сайта*',
    '',
    `Имя: ${escapeMarkdown(name.trim())}`,
    `Телефон: ${escapeMarkdown(phone.trim())}`,
    `Проблема: ${escapeMarkdown((problem || 'Не указана').trim())}`,
    `Время: ${escapeMarkdown(timestamp)}`
  ].join('\n');

  try {
    const tgResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'MarkdownV2'
      })
    });

    if (!tgResponse.ok) {
      const errBody = await tgResponse.text();
      console.error('Telegram API error:', errBody);
      return res.status(502).json({ error: 'Не удалось отправить сообщение' });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('send-form error:', err);
    return res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
}