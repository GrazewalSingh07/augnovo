/**
 * Coupon management CLI — temporary until GitHub billing is fixed and
 * the /api/coupons backend route is deployed.
 *
 * Usage:
 *   node coupons.js list
 *   node coupons.js create --code SAVE20 --type percentage --value 20 --desc "20% off"
 *   node coupons.js create --code FLAT10 --type fixed --value 10 --max 100 --desc "$10 off"
 *   node coupons.js deactivate SAVE20
 *   node coupons.js delete SAVE20
 */

require('dotenv').config({ path: 'apps/backend/.env' });
const mongoose = require('mongoose');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const { Coupon } = require('@augnovo/db');

  const [,, cmd, ...args] = process.argv;
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) flags[args[i].slice(2)] = args[i + 1];
  }

  if (cmd === 'list') {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    if (!coupons.length) { console.log('No coupons yet.'); return; }
    console.log('\n Code        | Type       | Value | Used   | Active | Expires');
    console.log(' -----------   ----------   -----   ------   ------   -------');
    coupons.forEach(c => {
      const used = c.maxUses ? `${c.usedCount}/${c.maxUses}` : `${c.usedCount}/∞`;
      const exp = c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—';
      console.log(` ${c.code.padEnd(12)} ${c.type.padEnd(11)} ${String(c.value).padEnd(6)} ${used.padEnd(7)} ${c.isActive ? 'yes' : 'no'.padEnd(6)} ${exp}`);
    });
    console.log();

  } else if (cmd === 'create') {
    if (!flags.code || !flags.type || !flags.value)
      return console.error('Usage: node coupons.js create --code X --type percentage|fixed --value N');
    const coupon = await Coupon.create({
      code: flags.code.toUpperCase().trim(),
      description: flags.desc || '',
      type: flags.type,
      value: Number(flags.value),
      maxUses: flags.max ? Number(flags.max) : null,
      appliesTo: flags.plans ? flags.plans.split(',') : [],
      isActive: true,
      expiresAt: flags.expires ? new Date(flags.expires) : null,
    });
    console.log(`✓ Created: ${coupon.code} — ${coupon.type === 'percentage' ? coupon.value + '%' : '$' + coupon.value} off`);

  } else if (cmd === 'deactivate') {
    const code = args[0]?.toUpperCase();
    await Coupon.findOneAndUpdate({ code }, { isActive: false });
    console.log(`✓ Deactivated: ${code}`);

  } else if (cmd === 'delete') {
    const code = args[0]?.toUpperCase();
    await Coupon.findOneAndDelete({ code });
    console.log(`✓ Deleted: ${code}`);

  } else {
    console.log('Commands: list | create | deactivate | delete');
  }

  await mongoose.disconnect();
}

main().catch(e => { console.error(e.message); process.exit(1); });
