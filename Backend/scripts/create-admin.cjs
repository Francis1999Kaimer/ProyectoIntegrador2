'use strict';
// Crea una cuenta de administrador. En producción no hay cuentas demo, así que el primer
// administrador se crea con este script dentro del contenedor del backend:
//   docker compose -f docker-compose.prod.yml exec backend node scripts/create-admin.cjs <usuario> "<Nombre visible>"
// Genera una contraseña temporal que se muestra una sola vez; el sistema obliga a cambiarla al entrar.
const { randomBytes, randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

async function main() {
  const [username, displayName] = process.argv.slice(2);
  if (!/^[A-Za-z0-9_.-]{3,64}$/.test(username ?? '') || !displayName?.trim()) {
    console.error('Uso: node scripts/create-admin.cjs <usuario> "<Nombre visible>"');
    console.error('El usuario lleva de 3 a 64 caracteres: letras, números, guion bajo, punto o guion.');
    process.exitCode = 1;
    return;
  }
  const prisma = new PrismaClient();
  try {
    if (await prisma.users.findFirst({ where: { username }, select: { id: true } })) {
      console.error(`Ya existe la cuenta "${username}". Elige otro usuario o restablece su contraseña desde la app.`);
      process.exitCode = 1;
      return;
    }
    const password = randomBytes(12).toString('base64url');
    await prisma.users.create({ data: {
      id: randomUUID(), username, display_name: displayName.trim().slice(0, 120),
      password_hash: await bcrypt.hash(password, 12), role: 'admin', status: 'active', must_change_password: true
    } });
    console.log(`Administrador "${username}" creado.`);
    console.log(`Contraseña temporal: ${password}`);
    console.log('Al iniciar sesión, el sistema pedirá cambiarla.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  // Sin detalles: un error de Prisma puede incluir la cadena de conexión.
  console.error('No se pudo crear la cuenta. Revisa que MySQL esté disponible.');
  process.exitCode = 1;
});
