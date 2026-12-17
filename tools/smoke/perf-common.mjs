// 두 성능 점검에서 같은 조건으로 크롬을 설정하고 CPU 표본을 모은다.
export async function setupPerf(page, browser, slow) {
  await Promise.all(['Page', 'Runtime', 'Performance'].map(domain => page.send(`${domain}.enable`)));
  await browser.send('Browser.setDownloadBehavior', { behavior: 'deny' });
  await page.send('Emulation.setCPUThrottlingRate', { rate: slow });
}

export async function startProfile(page) {
  await page.send('Profiler.enable');
  await page.send('Profiler.setSamplingInterval', { interval: 500 });
  await page.send('Profiler.start');
}

export async function stopProfile(page) {
  const { profile } = await page.send('Profiler.stop');
  const self = new Map();
  const byId = new Map(profile.nodes.map(n => [n.id, n.callFrame]));
  profile.samples.forEach((id, i) => {
    const f = byId.get(id);
    const key = `${f.functionName || '(익명)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0));
  });
  return [...self].sort((a, b) => b[1] - a[1]).slice(0, 14)
    .map(([k, v]) => `${k} ${Math.round(v / 1000)}ms`);
}
