import { verify } from './check.mjs';

const [path, variant] = process.argv.slice(2);
if (!path || (variant && variant !== '--fixed')) {
  console.error('Usage: node layoutlaw/check-site.mjs <owned-layout.css> [--fixed] > Result.lean');
  process.exitCode = 2;
} else {
  try {
    const result = await verify(variant === '--fixed', path);
    if (result.source) process.stdout.write(result.source);
    console.error(result.status, result.witness || '', result.detail);
    process.exitCode = { proved: 0, counterexample: 1, inconclusive: 2 }[result.status];
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
