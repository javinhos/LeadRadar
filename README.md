# LeadRadar 🎯
> AI-powered B2B lead generation from Reddit and Hacker News

## Stack
- **Backend**: FastAPI + Python 3.11
- **Frontend**: Next.js 14 (App Router) + Tailwind CSS
- **DB**: Supabase (PostgreSQL + Auth + RLS)
- **AI**: Anthropic Claude Haiku
- **Pagos**: Stripe Checkout + Webhooks
- **Deploy**: Railway (backend) + Vercel (frontend)

---

## Estructura del proyecto

```
leadradar/
├── backend/
│   ├── main.py           ← API principal (FastAPI)
│   ├── schema.sql        ← Base de datos (ejecutar en Supabase)
│   ├── requirements.txt  ← Dependencias Python
│   └── .env              ← Variables de entorno (NO subir a Git)
├── landing/
│   └── index.html        ← Landing page
├── dashboard/
│   └── Dashboard.jsx     ← Dashboard React
└── docs/
    ├── LeadRadar-Whitepaper.docx
    └── LeadRadar-Roadmap.docx
```

---

## Inicio rápido

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/tu-usuario/leadradar.git
cd leadradar/backend
pip install -r requirements.txt
```

### 2. Variables de entorno

Crea un archivo `.env` dentro de `backend/`:

```env
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_KEY=eyJ...
ANTHROPIC_KEY=sk-ant-...
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_PRO=price_...
FRONTEND_URL=http://localhost:3000
```

### 3. Inicializar base de datos

- Ve a supabase.com → tu proyecto → SQL Editor
- Pega y ejecuta el contenido de `backend/schema.sql`

### 4. Arrancar en local

```bash
cd backend
uvicorn main:app --reload --port 8000
```

La API estará en `http://localhost:8000`
Documentación automática en `http://localhost:8000/docs`

---

## Deploy

### Backend → Railway

```bash
npm install -g @railway/cli
railway login
railway new
railway up
```

Añade las variables de entorno en Railway Dashboard → Variables.

### Frontend → Vercel

```bash
npm install -g vercel
cd landing
vercel --prod
```

---

## Stripe — Configuración

1. Crea cuenta en stripe.com
2. Crea 2 productos en el Dashboard:
   - **Starter**: 29 EUR/mes → copia el Price ID → STRIPE_PRICE_STARTER
   - **Pro**: 79 EUR/mes → copia el Price ID → STRIPE_PRICE_PRO
3. Webhook endpoint: `https://tu-url.railway.app/api/webhook/stripe`
4. Eventos a escuchar:
   - `checkout.session.completed`
   - `invoice.payment_succeeded`
   - `customer.subscription.deleted`

Tarjeta de test: `4242 4242 4242 4242` · cualquier fecha futura · cualquier CVC

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | /health | Estado de la API |
| POST | /api/scan | Escanear leads por keyword |
| GET | /api/leads | Historial de leads paginado |
| GET | /api/me | Perfil y créditos del usuario |
| POST | /api/checkout | Crear sesión de pago Stripe |
| POST | /api/webhook/stripe | Webhook de Stripe |
| POST | /api/portal | Portal de facturación Stripe |
| GET | /api/analytics | Analytics del dashboard |

---

## Planes y créditos

| Plan | Precio | Creditos/mes |
|------|--------|--------------|
| Free | 0 EUR | 5 total |
| Starter | 29 EUR/mes | 100 |
| Pro | 79 EUR/mes | 500 |

1 credito = 1 scan (hasta 25 posts analizados con IA)
Coste real por scan: ~0.008 EUR · Margen bruto estimado: ~90%

---

## .gitignore recomendado

```
.env
__pycache__/
*.pyc
node_modules/
.DS_Store
.vercel
```
