# Nexus Feiras — site institucional

Página única da Nexus Feiras servida por Express. Os leads do "Fale Conosco" ficam num banco SQLite
no volume da Railway, com os dados pessoais cifrados (AES-256-GCM).

## Variáveis (só no painel da Railway, nunca no código)
| Variável | Para quê |
|---|---|
| `ENCRYPTION_KEY` | 64 caracteres hex. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Sem ela o servidor não sobe. **Guarde uma cópia segura: sem a chave os leads não podem ser lidos.** |
| `ADMIN_TOKEN` | Senha da área de leads (mínimo 20 caracteres). |
| `DATA_DIR` | Opcional. Padrão: `/data` (ponto de montagem do volume). |
| `CORS_ORIGINS` | Opcional. Domínios extras que podem enviar o formulário, separados por vírgula. |
| `ENCRYPTION_KEY_ANTERIOR` | Só durante uma troca de chave. |

## Ver os leads
`https://SEU-DOMINIO/admin/leads` → usuário qualquer, senha = `ADMIN_TOKEN`. Tem botão para baixar CSV (abre no Excel).

## Trocar a chave
1. Coloque a chave atual em `ENCRYPTION_KEY_ANTERIOR` e a nova em `ENCRYPTION_KEY`.
2. Abra `/admin/leads` uma vez (os registros são recifrados com a chave nova).
3. Remova `ENCRYPTION_KEY_ANTERIOR`.

## Rodar local
`npm install`, depois defina `ENCRYPTION_KEY` e `ADMIN_TOKEN` e rode `npm start` → http://localhost:3000 (o banco fica em `./data`).
