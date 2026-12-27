/** Shown while the dev server does not answer. It goes away by itself as soon as it does. */
export function waitingPage(origin: string, reason: string): string {
  const safe = (text: string) => text.replace(/[&<>"]/g, sign => `&#${sign.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Waiting for ${safe(origin)}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-content: center; text-align: center;
         font: 16px/1.5 ui-sans-serif, system-ui, sans-serif; background: #17150f; color: #f6f1e4 }
  i { width: 14px; height: 14px; margin: 0 auto 24px; border-radius: 50%; background: #ffd02e; animation: wait 1.4s infinite }
  code { color: #ffd02e } p { margin: 4px; opacity: .7 } h1 { font-size: 22px; margin: 0 0 8px; font-weight: 600 }
  @keyframes wait { 50% { transform: scale(.5); opacity: .4 } }
</style>
<i></i>
<h1>Nothing answers at <code>${safe(origin)}</code></h1>
<p>Start your dev server. This page opens yours as soon as it is there.</p>
<p>${safe(reason)}</p>
<script>
  setInterval(async () => {
    const answer = await fetch(location.href, { method: 'HEAD', headers: { accept: 'text/html' } }).catch(() => ({ status: 502 }));
    if (answer.status !== 502) location.reload();
  }, 1000);
</script>
</html>
`;
}
