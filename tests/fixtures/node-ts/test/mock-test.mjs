const fail = process.env.FIXTURE_FAIL === '1';
if (!fail) {
  console.log('✓ [S1] toggles theme');
  console.log('✓ [S2] persists theme');
  process.exit(0);
}
console.log('✓ [S1] toggles theme');
console.log('× [S2] persists theme');
process.exit(1);
