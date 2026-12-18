const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  next();
});
app.use('/assets', express.static(path.join(__dirname, 'assets'), { maxAge: '7d' }));
app.get(['/', '/nexus'], (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.use((req, res) => res.redirect('/'));

app.listen(PORT, () => console.log(`Nexus Feiras rodando na porta ${PORT}`));
