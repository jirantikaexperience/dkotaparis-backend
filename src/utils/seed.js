// src/utils/seed.js
// Seed data awal dkotaparis — jalankan: npm run db:seed

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = 12;

async function main() {
  console.log('🌱 Memulai seeding dkotaparis...\n');

  // ── 1. Users ──
  console.log('👤 Membuat users...');
  const passwordHash = await bcrypt.hash('dkotaparis123', BCRYPT_ROUNDS);

  const users = await Promise.all([
    prisma.user.upsert({
      where: { email: 'owner@dkotaparis.id' },
      update: {},
      create: { name: 'Dkotaparis Owner', email: 'owner@dkotaparis.id', passwordHash, role: 'OWNER' },
    }),
    prisma.user.upsert({
      where: { email: 'andi@dkotaparis.id' },
      update: {},
      create: { name: 'Andi Sutrisno', email: 'andi@dkotaparis.id', passwordHash, role: 'MANAGER' },
    }),
    prisma.user.upsert({
      where: { email: 'rizal@dkotaparis.id' },
      update: {},
      create: { name: 'Rizal Maulana', email: 'rizal@dkotaparis.id', passwordHash, role: 'CASHIER' },
    }),
    prisma.user.upsert({
      where: { email: 'budi@dkotaparis.id' },
      update: {},
      create: { name: 'Budi Waluyo', email: 'budi@dkotaparis.id', passwordHash, role: 'WAITER' },
    }),
    prisma.user.upsert({
      where: { email: 'joko@dkotaparis.id' },
      update: {},
      create: { name: 'Pak Joko', email: 'joko@dkotaparis.id', passwordHash, role: 'KITCHEN' },
    }),
  ]);
  console.log(`   ✅ ${users.length} users dibuat`);

  // ── 2. Tables (Meja) ──
  console.log('🪑 Membuat meja...');
  const tableData = [
    { number: 1, capacity: 4, floor: 'Lantai 1' },
    { number: 2, capacity: 2, floor: 'Lantai 1' },
    { number: 3, capacity: 4, floor: 'Lantai 1' },
    { number: 4, capacity: 6, floor: 'Lantai 1' },
    { number: 5, capacity: 2, floor: 'Lantai 1' },
    { number: 6, capacity: 4, floor: 'Lantai 1' },
    { number: 7, capacity: 4, floor: 'Lantai 2' },
    { number: 8, capacity: 2, floor: 'Lantai 2' },
    { number: 9, capacity: 6, floor: 'Lantai 2' },
    { number: 10, capacity: 8, floor: 'Lantai 2' },
  ];
  for (const t of tableData) {
    await prisma.table.upsert({
      where: { number: t.number },
      update: {},
      create: t,
    });
  }
  console.log(`   ✅ ${tableData.length} meja dibuat`);

  // ── 3. Categories ──
  console.log('📋 Membuat kategori menu...');
  const categories = await Promise.all([
    prisma.category.upsert({ where: { id: 'cat-makanan' }, update: {}, create: { id: 'cat-makanan', name: 'Makanan', sortOrder: 1 } }),
    prisma.category.upsert({ where: { id: 'cat-minuman' }, update: {}, create: { id: 'cat-minuman', name: 'Minuman', sortOrder: 2 } }),
    prisma.category.upsert({ where: { id: 'cat-dessert' }, update: {}, create: { id: 'cat-dessert', name: 'Dessert', sortOrder: 3 } }),
  ]);
  console.log(`   ✅ ${categories.length} kategori dibuat`);

  // ── 4. Menu Items ──
  console.log('🍽️  Membuat menu...');
  const menuItems = [
    { name: 'Mie Ayam Spesial', description: 'Dengan tambahan bakso & pangsit goreng renyah', price: 28000, categoryId: 'cat-makanan' },
    { name: 'Ayam Bakar Madu', description: 'Disajikan dengan lalapan & sambal', price: 45000, categoryId: 'cat-makanan' },
    { name: 'Nasi Goreng Spesial', description: 'Nasi goreng dengan telur mata sapi & kerupuk', price: 32000, categoryId: 'cat-makanan' },
    { name: 'Soto Betawi', description: 'Kuah santan kental, daging empuk', price: 32000, categoryId: 'cat-makanan' },
    { name: 'Gado-Gado Jakarta', description: 'Sayuran segar dengan bumbu kacang', price: 22000, categoryId: 'cat-makanan' },
    { name: 'Es Teh Manis', description: 'Teh pilihan dengan es batu', price: 8000, categoryId: 'cat-minuman' },
    { name: 'Jus Alpukat', description: 'Alpukat segar blender', price: 18000, categoryId: 'cat-minuman' },
    { name: 'Es Jeruk Peras', description: 'Jeruk segar diperas langsung', price: 12000, categoryId: 'cat-minuman' },
    { name: 'Pudding Cokelat', description: 'Pudding lembut dengan saus cokelat', price: 15000, categoryId: 'cat-dessert' },
    { name: 'Es Krim Vanilla', description: '2 scoop es krim vanilla premium', price: 20000, categoryId: 'cat-dessert' },
  ];

  for (const item of menuItems) {
    await prisma.menuItem.create({ data: item }).catch(() => {}); // skip jika sudah ada
  }
  console.log(`   ✅ ${menuItems.length} menu dibuat`);

  // ── 5. Stock Items ──
  console.log('📦 Membuat stok awal...');
  const stockItems = [
    { name: 'Beras', unit: 'kg', quantity: 24, minQuantity: 10, category: 'Bahan Dasar' },
    { name: 'Ayam Potong', unit: 'kg', quantity: 2.8, minQuantity: 5, category: 'Protein' },
    { name: 'Telur Ayam', unit: 'pcs', quantity: 6, minQuantity: 50, category: 'Protein' },
    { name: 'Minyak Goreng', unit: 'liter', quantity: 3.5, minQuantity: 5, category: 'Bumbu & Minyak' },
    { name: 'Bawang Putih', unit: 'kg', quantity: 1.3, minQuantity: 0.5, category: 'Bumbu & Minyak' },
    { name: 'Gula Pasir', unit: 'kg', quantity: 2, minQuantity: 3, category: 'Bumbu & Minyak' },
    { name: 'Teh Celup', unit: 'pcs', quantity: 180, minQuantity: 50, category: 'Minuman' },
    { name: 'Alpukat', unit: 'kg', quantity: 8, minQuantity: 3, category: 'Minuman' },
  ];
  for (const item of stockItems) {
    await prisma.stockItem.create({ data: item }).catch(() => {});
  }
  console.log(`   ✅ ${stockItems.length} stok dibuat`);

  console.log('\n✨ Seeding selesai!');
  console.log('\n📋 Akun default (semua password: dkotaparis123):');
  console.log('   owner@dkotaparis.id   → OWNER');
  console.log('   andi@dkotaparis.id    → MANAGER');
  console.log('   rizal@dkotaparis.id   → CASHIER');
  console.log('   budi@dkotaparis.id    → WAITER');
  console.log('   joko@dkotaparis.id    → KITCHEN\n');
}

main()
  .catch((e) => { console.error('❌ Seed gagal:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
