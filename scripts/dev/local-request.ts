import type { IncomingHttpHeaders } from 'node:http';

export function isLocalRequest(req: { socket: { remoteAddress?: string }; headers: IncomingHttpHeaders; method?: string }) {
  const localAddresses = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
  if (!localAddresses.includes(req.socket.remoteAddress ?? '')) return false;
  const host = req.headers.host || '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  if (req.headers.origin && req.headers.origin !== `http://${host}`) return false;
  return req.method === 'GET' || req.headers.origin === `http://${host}`;
}
