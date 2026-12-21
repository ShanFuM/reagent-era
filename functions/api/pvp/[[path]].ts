interface Env {
  PVP: Fetcher;
}

export const onRequest: PagesFunction<Env> = ({ request, env }) => {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if ((origin !== null && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return Response.json({ message: '此页面无法使用好友对战服务。' }, { status: 403 });
  }

  url.pathname = url.pathname.slice('/api/pvp'.length) || '/';
  const forwarded = new Request(url, request);
  // 同源 GET 通常没有 Origin，补齐现有房间服务的来源校验所需字段。
  forwarded.headers.set('Origin', url.origin);
  // 原样返回响应，保留 WebSocket 升级和子协议。
  return env.PVP.fetch(forwarded);
};
