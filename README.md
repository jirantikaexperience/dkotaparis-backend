# dkotaparis Backend API

Backend sistem kasir rumah makan **dkotaparis** — Node.js + Express + Prisma + PostgreSQL (Supabase).

---

## 🛠️ Tech Stack

| Layer | Teknologi |
|---|---|
| Runtime | Node.js 18+ |
| Framework | Express.js |
| Database | PostgreSQL (Supabase) |
| ORM | Prisma |
| Auth | JWT (access + refresh token) |
| Real-time | Socket.io |
| Hosting | Railway (gratis) |

---

## 🚀 Setup Awal

### 1. Clone & Install

```bash
git clone <repo>
cd dkotaparis-backend
npm install
```

### 2. Setup Environment

```bash
cp .env.example .env
# Edit .env dengan kredensial Supabase kamu
```

### 3. Setup Supabase

1. Buat akun di [supabase.com](https://supabase.com)
2. Buat project baru
3. Ambil **Connection String** dari: Settings → Database → Connection string (URI)
4. Paste ke `DATABASE_URL` di `.env`

### 4. Migrate & Seed Database

```bash
npm run db:generate    # generate Prisma client
npm run db:migrate     # buat tabel di database
npm run db:seed        # isi data awal (user, meja, menu, stok)
```

### 5. Jalankan Server

```bash
npm run dev    # development (auto-restart)
npm start      # production
```

Server berjalan di `http://localhost:3000`

---

## 📡 API Endpoints

### Auth
| Method | Endpoint | Akses | Deskripsi |
|---|---|---|---|
| POST | `/api/auth/login` | Public | Login |
| POST | `/api/auth/register` | Owner/Mgr | Buat user baru |
| POST | `/api/auth/refresh` | Public | Refresh token |
| POST | `/api/auth/change-password` | Auth | Ganti password |
| GET | `/api/auth/me` | Auth | Data user login |

### Users
| Method | Endpoint | Akses | Deskripsi |
|---|---|---|---|
| GET | `/api/users` | Owner/Mgr | List semua user |
| GET | `/api/users/:id` | Owner/Mgr | Detail user |
| POST | `/api/users` | Owner/Mgr | Tambah user |
| PATCH | `/api/users/:id` | Owner/Mgr | Edit user |
| DELETE | `/api/users/:id` | Owner/Mgr | Nonaktifkan user |

> Modul lain (Tables, Menu, Orders, Payments, Stock, Reports) menyusul.

---

## 🔐 Autentikasi

Semua endpoint yang butuh auth harus mengirimkan header:

```
Authorization: Bearer <accessToken>
```

Token didapat dari response login:
```json
{
  "data": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "expiresIn": "7d"
  }
}
```

---

## 🔌 Socket.io Events

| Event | Arah | Deskripsi |
|---|---|---|
| `join:kitchen` | Client → Server | Dapur join room |
| `join:cashier` | Client → Server | Kasir join room |
| `join:table` | Client → Server | Customer join room meja |
| `order:created` | Server → Kitchen | Order baru masuk |
| `order:item:updated` | Server → All | Status item berubah |
| `table:status:changed` | Server → Cashier | Status meja berubah |
| `payment:success` | Server → All | Pembayaran berhasil |

---

## 📁 Struktur Project

```
dkotaparis-backend/
├── prisma/
│   └── schema.prisma          # Skema database
├── src/
│   ├── config/
│   │   └── prisma.js          # Prisma singleton
│   ├── controllers/
│   │   ├── auth.controller.js
│   │   └── user.controller.js
│   ├── middleware/
│   │   ├── auth.middleware.js  # JWT verify + role check
│   │   ├── error.middleware.js # Global error handler
│   │   └── validate.middleware.js
│   ├── routes/
│   │   ├── auth.routes.js
│   │   ├── user.routes.js
│   │   └── ...                # Modul lain menyusul
│   ├── utils/
│   │   ├── jwt.js             # Token helpers
│   │   ├── response.js        # Standar response format
│   │   ├── socket.js          # Socket.io handlers
│   │   └── seed.js            # Data awal
│   └── index.js               # Entry point
├── .env.example
├── package.json
└── README.md
```

---

## 🌐 Deploy ke Railway

1. Push ke GitHub
2. Buat project baru di [railway.app](https://railway.app)
3. Connect GitHub repo
4. Set environment variables (sama seperti `.env`)
5. Railway otomatis detect Node.js dan deploy

---

## 📋 Default Accounts (setelah seed)

Password semua akun: `dkotaparis123`

| Email | Role |
|---|---|
| owner@dkotaparis.id | OWNER |
| andi@dkotaparis.id | MANAGER |
| rizal@dkotaparis.id | CASHIER |
| budi@dkotaparis.id | WAITER |
| joko@dkotaparis.id | KITCHEN |
