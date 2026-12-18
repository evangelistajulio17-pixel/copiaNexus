'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { cifrar, decifrar, indice } = require('./server/cripto');

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
if (ADMIN_TOKEN && ADMIN_TOKEN.length < 20) throw new Error('ADMIN_TOKEN precisa ter pelo menos 20 caracteres.');

// ---------- Banco (no volume da Railway) ----------
// Na Railway, monte o volume em /data. Localmente usa ./data.
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'nexus-leads.db'));
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  assunto TEXT NOT NULL,
  nome TEXT NOT NULL,
  empresa TEXT,
  email TEXT NOT NULL,
  email_indice TEXT NOT NULL,
  telefone TEXT,
  mensagem TEXT,
  origem TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email_indice)');

const CAMPOS_CIFRADOS = ['nome', 'empresa', 'email', 'telefone', 'mensagem'];
const ASSUNTOS = [
  'Quero expor na Expo-Hospital Brasil',
  'Quero expor na Expo-Dental Brasil',
  'Patrocínio / Parceria Institucional',
  'Informações sobre visita profissional',
  'Novos eventos / outros assuntos'
];

function lerLead(row) {
  const lead = { id: row.id, criado_em: row.criado_em, assunto: row.assunto, origem: row.origem };
  const migrar = {};
  for (const c of CAMPOS_CIFRADOS) {
    const { texto, precisaMigrar } = decifrar(row[c], c);
    lead[c] = texto;
    if (precisaMigrar) migrar[c] = cifrar(texto, c);
  }
  if (Object.keys(migrar).length) {
    const sets = Object.keys(migrar).map(k => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE leads SET ${sets}, email_indice = @email_indice WHERE id = @id`)
      .run({ ...migrar, email_indice: indice(lead.email), id: row.id });
  }
  return lead;
}

// ---------- App ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Content-Security-Policy': [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
      "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com",
      "img-src 'self' data: https://expohospitalbrasil.com.br https://i.postimg.cc",
      "connect-src 'self'"
    ].join('; '),
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  next();
});

// Bloqueia arquivos internos (o site só serve index.html e /assets)
app.use((req, res, next) => {
  if (/^\/(server|data|node_modules|\.git|\.env|package(-lock)?\.json|.*\.db)/i.test(req.path)) return res.status(404).end();
  next();
});

app.use('/assets', express.static(path.join(__dirname, 'assets'), { maxAge: '7d', dotfiles: 'deny' }));
app.get(['/', '/nexus'], (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

// ---------- API ----------
const ORIGENS = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (origin && ORIGENS.includes(origin)) {
    res.set({ 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use('/api', express.json({ limit: '10kb' }));

// Limite simples por IP: 5 envios a cada 10 minutos
const tentativas = new Map();
function limite(req, res, next) {
  const agora = Date.now(), janela = 10 * 60 * 1000;
  const lista = (tentativas.get(req.ip) || []).filter(t => agora - t < janela);
  if (lista.length >= 5) return res.status(429).json({ ok: false, erro: 'Muitas tentativas. Tente de novo em alguns minutos.' });
  lista.push(agora); tentativas.set(req.ip, lista);
  next();
}
setInterval(() => { const a = Date.now(); for (const [ip, l] of tentativas) if (l.every(t => a - t > 600000)) tentativas.delete(ip); }, 600000).unref();

const limpar = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/g, '').trim().slice(0, max);

app.post('/api/contato', limite, (req, res) => {
  const b = req.body || {};
  if (b.site) return res.json({ ok: true }); // honeypot: robô preencheu o campo escondido
  const d = {
    nome: limpar(b.nome, 120),
    empresa: limpar(b.empresa, 120),
    email: limpar(b.email, 160).toLowerCase(),
    telefone: limpar(b.telefone, 20).replace(/[^\d()+\-\s]/g, ''),
    assunto: limpar(b.assunto, 80),
    mensagem: limpar(b.mensagem, 2000)
  };
  if (d.nome.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email) || !ASSUNTOS.includes(d.assunto)) {
    return res.status(400).json({ ok: false, erro: 'Preencha nome, e-mail válido e assunto.' });
  }
  db.prepare(`INSERT INTO leads (criado_em, assunto, nome, empresa, email, email_indice, telefone, mensagem, origem)
              VALUES (@criado_em, @assunto, @nome, @empresa, @email, @email_indice, @telefone, @mensagem, @origem)`)
    .run({
      criado_em: new Date().toISOString(),
      assunto: d.assunto,
      nome: cifrar(d.nome, 'nome'),
      empresa: cifrar(d.empresa, 'empresa'),
      email: cifrar(d.email, 'email'),
      email_indice: indice(d.email),
      telefone: cifrar(d.telefone, 'telefone'),
      mensagem: cifrar(d.mensagem, 'mensagem'),
      origem: limpar(req.get('referer'), 200)
    });
  res.json({ ok: true });
});

// ---------- Área de leads (só com ADMIN_TOKEN) ----------
function autorizado(req) {
  if (!ADMIN_TOKEN) return false;
  const h = req.get('authorization') || '';
  if (!h.startsWith('Basic ')) return false;
  const senha = Buffer.from(h.slice(6), 'base64').toString('utf8').split(':').slice(1).join(':');
  const a = crypto.createHash('sha256').update(senha).digest();
  const b = crypto.createHash('sha256').update(ADMIN_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}
function exigirAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (autorizado(req)) return next();
  res.set('WWW-Authenticate', 'Basic realm="Leads Nexus", charset="UTF-8"').status(401).send('Acesso restrito.');
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todos = () => db.prepare('SELECT * FROM leads ORDER BY id DESC').all().map(lerLead);

app.get('/admin/leads', exigirAdmin, (req, res) => {
  const lista = todos();
  const linhas = lista.map(l => `<tr><td>${esc(new Date(l.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</td><td>${esc(l.assunto)}</td><td>${esc(l.nome)}</td><td>${esc(l.empresa)}</td><td>${esc(l.email)}</td><td>${esc(l.telefone)}</td><td>${esc(l.mensagem)}</td></tr>`).join('');
  res.send(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Leads Nexus Feiras</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#1a1840}h1{font-size:22px}a.b{display:inline-block;background:#c8891a;color:#1a1840;padding:8px 16px;border-radius:4px;text-decoration:none;font-weight:600;margin-bottom:16px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}th{background:#25215e;color:#fff}tr:nth-child(even){background:#f6efe5}</style></head>
<body><h1>Leads do site Nexus Feiras (${lista.length})</h1><a class="b" href="/admin/leads.csv">Baixar planilha (CSV)</a>
<table><tr><th>Data</th><th>Assunto</th><th>Nome</th><th>Empresa</th><th>E-mail</th><th>Telefone</th><th>Mensagem</th></tr>${linhas || '<tr><td colspan="7">Nenhum lead ainda.</td></tr>'}</table></body></html>`);
});

app.get('/admin/leads.csv', exigirAdmin, (req, res) => {
  const cel = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const cab = ['Data', 'Assunto', 'Nome', 'Empresa', 'E-mail', 'Telefone', 'Mensagem'];
  const linhas = todos().map(l => [new Date(l.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), l.assunto, l.nome, l.empresa, l.email, l.telefone, l.mensagem].map(cel).join(';'));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="leads-nexus.csv"' });
  res.send('\uFEFF' + [cab.join(';'), ...linhas].join('\r\n'));
});

app.use((req, res) => res.redirect('/'));

// Erros (JSON inválido, corpo grande etc.) sem expor detalhes
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Erro:', err.message);
  res.status(status).json({ ok: false, erro: status === 413 ? 'Mensagem muito grande.' : 'Não foi possível processar o envio.' });
});

app.listen(PORT, () => console.log(`Nexus Feiras rodando na porta ${PORT} — banco em ${DATA_DIR}`));
