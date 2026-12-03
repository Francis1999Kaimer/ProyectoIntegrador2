const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateEnvironment } = require('../dist/config/environment');
const { HealthController } = require('../dist/health/health.controller');
const { checkSchema } = require('../scripts/check-schema.cjs');
const contract = require('../scripts/schema-contract.json');

test('configuration rejects missing URL, invalid port, non-HTTP and path origins', () => {
  const good = { DATABASE_URL: 'mysql://test:test@localhost:3306/test', JWT_SECRET: 'test-only-secret-32-characters-long' };
  assert.throws(() => validateEnvironment({}));
  assert.throws(() => validateEnvironment({ ...good, JWT_SECRET: 'short' }));
  assert.throws(() => validateEnvironment({ ...good, PORT: 0 }));
  assert.throws(() => validateEnvironment({ ...good, CORS_ORIGINS: 'javascript:alert(1)' }));
  assert.throws(() => validateEnvironment({ ...good, CORS_ORIGINS: 'http://localhost:5173/path' }));
  assert.equal(validateEnvironment(good).PORT, 3000);
  assert.ok(validateEnvironment(good).CORS_ORIGINS.includes('https://proyecto-integrador2-two.vercel.app'));
});
test('health failure returns generic 503 without driver secrets', async () => {
  const controller = new HealthController({ $queryRaw: async () => { throw new Error('mysql://secret'); } });
  await assert.rejects(controller.check(), error => error.getStatus() === 503 && !JSON.stringify(error.getResponse()).includes('secret'));
});
test('health success queries the database', async () => {
  let queried = false;
  const controller = new HealthController({ $queryRaw: async () => { queried = true; return []; } });
  assert.deepEqual(await controller.check(), { status: 'ok', database: 'up' });
  assert.equal(queried, true);
});
test('baseline guard refuses empty, incomplete and incompatible schemas', () => {
  const fixture = {
    tables: contract.map(t => ({ TABLE_NAME: t.name })),
    columns: contract.flatMap(t => t.columns.map(c => ({ TABLE_NAME: t.name, COLUMN_NAME: c.name, COLUMN_TYPE: c.type, IS_NULLABLE: c.nullable ? 'YES' : 'NO' }))),
    fks: contract.flatMap(t => t.fks.map(f => ({ TABLE_NAME: t.name, CONSTRAINT_NAME: f.name, COLUMN_NAME: f.column, REFERENCED_TABLE_NAME: f.target, REFERENCED_COLUMN_NAME: f.ref, DELETE_RULE: f.delete, UPDATE_RULE: 'RESTRICT' }))),
    checks: contract.flatMap(t => t.checks.map(c => ({ TABLE_NAME: t.name, CONSTRAINT_NAME: c }))),
    indexes: contract.flatMap(t => t.indexes.map(i => ({ TABLE_NAME: t.name, INDEX_NAME: i.name, COLS: i.columns, NON_UNIQUE: i.unique ? 0 : 1 })))
  };
  assert.deepEqual(checkSchema(fixture), []);
  assert.ok(checkSchema({ tables: [], columns: [], fks: [], checks: [], indexes: [] }).length);
  assert.ok(checkSchema({ ...fixture, checks: [] }).length);
  assert.ok(checkSchema({ ...fixture, indexes: [] }).length);
  const changed = structuredClone(fixture);
  changed.columns[0].COLUMN_TYPE = 'varchar(1)';
  assert.ok(checkSchema(changed).length);
});

// R01 del APF2: el arranque no crea cuentas con clave conocida. Solo con DEMO_ACCOUNTS=true,
// fuera de producción y con una clave propia en DEMO_PASSWORD.
const { CatalogBootstrapService, demoAccountsPassword } = require('../dist/bootstrap/catalog-bootstrap.service');
function bootstrapDb() {
  const calls = [];
  const table = name => new Proxy({}, { get: (_, method) => async args => {
    calls.push(name + '.' + String(method));
    if (name === 'levels' && method === 'findMany') return [{ id: 1, slug: 'exploradores' }, { id: 2, slug: 'aventureros' }, { id: 3, slug: 'expertos' }];
    if (name === 'courses' && method === 'upsert') return { id: 'course' };
    if (name === 'users' && method === 'createMany') calls.users = args.data;
    return method === 'findFirst' ? null : {};
  } });
  const tx = new Proxy({}, { get: (_, name) => table(String(name)) });
  return { calls, db: { $transaction: async fn => fn(tx) } };
}
async function bootstrapWith(env) {
  const saved = { ...process.env };
  Object.assign(process.env, { DEMO_ACCOUNTS: '', DEMO_PASSWORD: '' }, env);
  try {
    const { calls, db } = bootstrapDb();
    await new CatalogBootstrapService(db, { hash: async value => 'hash:' + value.length }).onApplicationBootstrap();
    return calls;
  } finally { process.env = saved; }
}
test('demo accounts need DEMO_ACCOUNTS=true, a non-production environment and their own password', () => {
  assert.equal(demoAccountsPassword({ NODE_ENV: 'development' }), null);
  assert.equal(demoAccountsPassword({ NODE_ENV: 'production', DEMO_ACCOUNTS: 'true', DEMO_PASSWORD: 'una-clave-larga-1' }), null);
  assert.throws(() => demoAccountsPassword({ NODE_ENV: 'development', DEMO_ACCOUNTS: 'true', DEMO_PASSWORD: 'corta' }), /DEMO_PASSWORD/);
  assert.throws(() => demoAccountsPassword({ NODE_ENV: 'development', DEMO_ACCOUNTS: 'true' }), /DEMO_PASSWORD/);
  assert.equal(demoAccountsPassword({ NODE_ENV: 'development', DEMO_ACCOUNTS: 'true', DEMO_PASSWORD: 'una-clave-larga-1' }), 'una-clave-larga-1');
});
test('production startup creates the catalog but no demo accounts, even with DEMO_ACCOUNTS=true', async () => {
  const calls = await bootstrapWith({ NODE_ENV: 'production', DEMO_ACCOUNTS: 'true', DEMO_PASSWORD: 'una-clave-larga-1' });
  assert.ok(!calls.includes('users.createMany'), 'no crea usuarios demo en producción');
  assert.ok(calls.includes('levels.createMany') && calls.includes('lessons.createMany'), 'sí crea el catálogo');
  const plain = await bootstrapWith({ NODE_ENV: 'development' });
  assert.ok(!plain.includes('users.createMany'), 'sin DEMO_ACCOUNTS tampoco');
  const demo = await bootstrapWith({ NODE_ENV: 'development', DEMO_ACCOUNTS: 'true', DEMO_PASSWORD: 'una-clave-larga-1' });
  assert.deepEqual(demo.users.map(u => u.role), ['student', 'teacher', 'admin']);
  assert.ok(demo.users.every(u => u.password_hash === 'hash:17'), 'usa la clave de DEMO_PASSWORD, no una fija');
});
