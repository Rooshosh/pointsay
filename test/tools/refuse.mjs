/**
 * Loaded into the server process and its worker threads (node --import): writes down every connection they ask for, and
 * refuses all but those to the addresses in ALLOWED.
 */
import dgram from 'node:dgram';
import dns from 'node:dns';
import { appendFileSync } from 'node:fs';
import net from 'node:net';

const allowed = process.env.ALLOWED.split(',');
const note = text => appendFileSync(process.env.CONNECTIONS, `${text}\n`);

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [first] = Array.isArray(args[0]) ? args[0] : args;
  const { host = 'localhost', port, path } = typeof first === 'object' ? first : { port: first, host: args[1] };
  const address = path ?? `${host}:${port}`;
  note(address);
  if (allowed.includes(address)) return connect.apply(this, args);
  process.nextTick(() => this.destroy(Object.assign(new Error(`refused: ${address}`), { code: 'ECONNREFUSED' })));
  return this;
};

const send = dgram.Socket.prototype.send;
dgram.Socket.prototype.send = function (...args) {
  note('udp');
  return send.apply(this, args);
};

for (const name of ['lookup', 'resolve', 'resolve4', 'resolve6']) {
  const original = dns[name];
  dns[name] = (host, ...rest) => {
    if (host !== 'localhost' && !net.isIP(host)) note(`dns ${host}`);
    return original(host, ...rest);
  };
}
