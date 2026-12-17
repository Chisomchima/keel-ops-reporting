// Makes one DASHBOARD_ACCOUNTS entry.  npm run add-user -- <username> <role> [password]
// Leave the password out to generate one. Paste the printed entry into DASHBOARD_ACCOUNTS (comma separated).
import { randomBytes, scryptSync } from 'crypto';

const ROLES = ['admin', 'leadership', 'sales', 'delivery', 'people'];
const [user, role, given] = process.argv.slice(2);
if (!user || !/^[a-z0-9._@-]+$/i.test(user) || !ROLES.includes(role)) {
  console.error(`Usage: npm run add-user -- <username> <role> [password]\nRoles: ${ROLES.join(', ')}`);
  process.exit(1);
}
const password = given ?? randomBytes(12).toString('base64url');
if (password.length < 10) { console.error('Use a password of at least 10 characters.'); process.exit(1); }
const salt = randomBytes(16);
const entry = `${user.toLowerCase()}:${role}:${salt.toString('hex')}.${scryptSync(password, salt, 64).toString('hex')}`;
console.log(`Account entry (for DASHBOARD_ACCOUNTS):\n${entry}`);
if (!given) console.log(`\nGenerated password for ${user}: ${password}\nShare it privately; it isn't stored anywhere.`);
