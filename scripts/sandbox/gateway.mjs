/**
 * 模型 API 单一出口：在内部网络里冒充 API_HOST，把 443 端口的 TCP 原样转发给真正的 API_HOST。
 * TLS 仍由 Agent 与 API 端到端完成；其他域名和端口都没有出口。
 */
import dns from 'node:dns';
import net from 'node:net';

const host = process.env.API_HOST;
// 内部网络里 API_HOST 这个名字指向本容器，必须绕开 Docker DNS 解析真实地址
const resolver = new dns.promises.Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);

net.createServer(async (client) => {
  client.on('error', () => client.destroy());
  try {
    const [ip] = await resolver.resolve4(host);
    const upstream = net.connect(443, ip);
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
    client.pipe(upstream).pipe(client);
  } catch (err) {
    console.error(`[gateway] ${err.message}`);
    client.destroy();
  }
}).listen(443, () => console.log('[gateway] ready'));
