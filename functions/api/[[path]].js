// Proxy /api/* to the live Vercel backend so this preview uses the real API.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = 'https://mis-smart-campus.vercel.app' + url.pathname + url.search;
  return fetch(new Request(target, context.request));
}
