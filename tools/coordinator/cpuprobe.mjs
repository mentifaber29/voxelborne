// Every 10 s: how much single-thread work this machine does in 200 ms (million loop steps), with the time.
// Usage: node cpuprobe.mjs <minutes> >> file
const minutes = Number(process.argv[2] ?? 60);
const end = Date.now() + minutes * 60000;
function burst() {
  const stop = performance.now() + 200;
  let n = 0, x = 1;
  while (performance.now() < stop) { for (let i = 0; i < 20000; i++) x = (x * 1664525 + 1013904223) >>> 0; n += 20000; }
  return n / 1e6;
}
function tick() {
  console.log(`${new Date().toISOString()} ${burst().toFixed(1)}`);
  if (Date.now() < end) setTimeout(tick, 10000);
}
tick();
