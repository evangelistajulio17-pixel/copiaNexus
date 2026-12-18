// Criptografia dos dados pessoais (AES-256-GCM + HKDF-SHA256)
'use strict';
const crypto = require('crypto');

const VERSAO = 'v2';

function lerChave(hex, nome) {
  if (!hex) return null;
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(`${nome} precisa ter 64 caracteres hexadecimais (256 bits).`);
  }
  const mestra = Buffer.from(hex, 'hex');
  const derivar = (info) => Buffer.from(crypto.hkdfSync('sha256', mestra, Buffer.alloc(0), info, 32));
  return { cifra: derivar('nexus:cifra:v2'), indice: derivar('nexus:indice:v2') };
}

const atual = lerChave(process.env.ENCRYPTION_KEY, 'ENCRYPTION_KEY');
if (!atual) throw new Error('ENCRYPTION_KEY não definida. O servidor não sobe sem ela.');
const anterior = lerChave(process.env.ENCRYPTION_KEY_ANTERIOR, 'ENCRYPTION_KEY_ANTERIOR');

function cifrar(texto, campo) {
  if (texto === null || texto === undefined || texto === '') return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', atual.cifra, iv);
  c.setAAD(Buffer.from(campo, 'utf8'));
  const dados = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return `${VERSAO}:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${dados.toString('base64')}`;
}

function tentar(chaves, partes, campo) {
  const [, iv, tag, dados] = partes;
  const d = crypto.createDecipheriv('aes-256-gcm', chaves.cifra, Buffer.from(iv, 'base64'));
  d.setAAD(Buffer.from(campo, 'utf8'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64')), d.final()]).toString('utf8');
}

// Retorna { texto, precisaMigrar } — precisaMigrar = true quando veio da chave anterior
function decifrar(valor, campo) {
  if (!valor) return { texto: '', precisaMigrar: false };
  const partes = String(valor).split(':');
  if (partes[0] !== VERSAO || partes.length !== 4) throw new Error('Formato de dado cifrado desconhecido.');
  try {
    return { texto: tentar(atual, partes, campo), precisaMigrar: false };
  } catch (e) {
    if (!anterior) throw e;
    return { texto: tentar(anterior, partes, campo), precisaMigrar: true };
  }
}

// Índice para buscar/deduplicar e-mail sem guardar o e-mail em claro
function indice(texto) {
  return crypto.createHmac('sha256', atual.indice).update(String(texto).trim().toLowerCase()).digest('hex');
}

module.exports = { cifrar, decifrar, indice };
