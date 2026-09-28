'use strict';

/** The only message this gateway sends. */
function otpText(code, minutes) {
  return [
    `*NyZen* verification code: *${code}*`,
    '',
    `It expires in ${minutes} minutes. Never share this code with anyone. NyZen will never ask you for it.`,
  ].join('\n');
}

/** International number, digits only, without the plus: 8801712345678. */
function validPhone(phone) {
  return /^[1-9]\d{7,14}$/.test(phone);
}

function validCode(code) {
  return /^\d{4,8}$/.test(code);
}

function toJid(phone) {
  return `${phone}@s.whatsapp.net`;
}

module.exports = { otpText, validPhone, validCode, toJid };
