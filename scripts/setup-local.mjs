import {randomBytes, pbkdf2Sync} from 'node:crypto';
import {existsSync, writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {stdin, stdout} from 'node:process';

const output = '.dev.vars';
if (existsSync(output)) {
  console.error(`${output} já existe. O instalador não substitui configurações existentes.`);
  process.exit(1);
}

let email;
let password;
if (stdin.isTTY) {
  const prompt = createInterface({input: stdin, output: stdout});
  try {
    email = (await prompt.question('E-mail do administrador master: ')).trim().toLowerCase();
  } finally {
    prompt.close();
  }
  stdout.write('Senha local (a digitação ficará oculta): ');
  password = await new Promise((resolve, reject) => {
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u0003') return finish(new Error('Instalação cancelada'));
        if (character === '\u007f') value = value.slice(0, -1);
        else if (character >= ' ' && value.length < 256) value += character;
      }
    };
    stdin.on('data', onData);
  });
} else {
  const chunks = [];
  for await (const chunk of stdin) chunks.push(chunk);
  const lines = Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8').split(/\r?\n/);
  email = (lines[0] || '').trim().toLowerCase();
  password = lines[1] || '';
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
  console.error('Informe um e-mail válido e uma senha de pelo menos 12 caracteres.');
  process.exit(1);
}

const secret = () => randomBytes(32).toString('hex');
const salt = secret();
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
password = '';
const values = {
  APP_ORIGIN: 'http://127.0.0.1:8080',
  ADMIN_EMAILS: email,
  ADMIN_PASSWORD_HASH: hash,
  ADMIN_PASSWORD_SALT: salt,
  SESSION_SECRET: secret(),
  JOBS_SECRET: secret(),
  WEBHOOK_SECRET: secret(),
  ZUCKPAY_WEBHOOK_SECRET: secret(),
  CLOWNPAY_WEBHOOK_SECRET: secret(),
  CHECKOUT_STARTED_TOKEN_SECRET: secret(),
  RESEND_API_KEY: '',
  EMAIL_FROM: '',
  EMAIL_REPLY_TO: '',
};
writeFileSync(output, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', {mode: 0o600, flag: 'wx'});
console.log(`${output} criado. Guarde sua senha: o projeto não a recupera em texto.`);
