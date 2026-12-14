// A stand-in DNS server and throwaway-domain list for lead checks (P2
// spec 5), so tests never ask real DNS or GitHub.
//
// DNS (UDP): every domain has a mail server, except
//   - the usual typo domains (gmial.com, yaho.com, hotmial.com, gmail.con)
//     and any name containing "nomail": no such domain;
//   - any name containing "nullmx": a null MX (RFC 7505, never takes mail);
//   - any name containing "slowdns": never answered (a timeout).
// HTTP: GET /disposable.txt is a list of 120 throwaway domains, the first
// of them mailinator.com and e2e-throwaway.test.
//
// Run directly (`node tests/e2e/fake-dns-server.mjs`) it listens on 4609;
// tests can also import startFakeDnsServer.
import dgram from "node:dgram";
import http from "node:http";
import { fileURLToPath } from "node:url";

export const FAKE_DNS_PORT = 4609;

const TYPOS = new Set(["gmial.com", "yaho.com", "hotmial.com", "gmail.con"]);
const TYPE_A = 1;
const TYPE_MX = 15;
const TYPE_AAAA = 28;

export const DISPOSABLE_LIST = [
  "mailinator.com",
  "e2e-throwaway.test",
  ...Array.from({ length: 118 }, (_, i) => `throwaway-${i}.test`),
];

function readName(msg, offset) {
  const labels = [];
  let i = offset;
  while (msg[i] !== 0) {
    const len = msg[i];
    labels.push(msg.subarray(i + 1, i + 1 + len).toString("latin1"));
    i += len + 1;
  }
  return { name: labels.join(".").toLowerCase(), end: i + 1 };
}

function encodeName(name) {
  const parts = name.split(".").filter(Boolean);
  return Buffer.concat([
    ...parts.map((p) =>
      Buffer.concat([Buffer.from([p.length]), Buffer.from(p, "latin1")]),
    ),
    Buffer.from([0]),
  ]);
}

function record(type, rdata) {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0xc00c, 0); // the question's name
  head.writeUInt16BE(type, 2);
  head.writeUInt16BE(1, 4); // IN
  head.writeUInt32BE(60, 6);
  head.writeUInt16BE(rdata.length, 10);
  return Buffer.concat([head, rdata]);
}

/** The answer for one query, or null to stay silent. */
export function answer(msg) {
  const { name, end } = readName(msg, 12);
  const qtype = msg.readUInt16BE(end);
  if (name.includes("slowdns")) return null;
  const question = msg.subarray(12, end + 4);
  let rcode = 0;
  const answers = [];
  if (TYPOS.has(name) || name.includes("nomail")) {
    rcode = 3; // NXDOMAIN
  } else if (qtype === TYPE_MX) {
    const pref = Buffer.alloc(2);
    pref.writeUInt16BE(name.includes("nullmx") ? 0 : 10, 0);
    const exchange = name.includes("nullmx")
      ? Buffer.from([0])
      : encodeName(`mx.${name}`);
    answers.push(record(TYPE_MX, Buffer.concat([pref, exchange])));
  } else if (qtype === TYPE_A && !name.includes("nullmx")) {
    answers.push(record(TYPE_A, Buffer.from([127, 0, 0, 1])));
  } else if (qtype === TYPE_AAAA) {
    // none
  }
  const header = Buffer.alloc(12);
  header.writeUInt16BE(msg.readUInt16BE(0), 0);
  header.writeUInt16BE(0x8180 | rcode, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(answers.length, 6);
  return Buffer.concat([header, question, ...answers]);
}

/** Starts both; resolves with a close function. */
export function startFakeDnsServer(port = FAKE_DNS_PORT) {
  const udp = dgram.createSocket("udp4");
  udp.on("message", (msg, rinfo) => {
    try {
      const reply = answer(msg);
      if (reply) udp.send(reply, rinfo.port, rinfo.address);
    } catch {
      // a malformed query: no answer
    }
  });
  const web = http.createServer((req, res) => {
    if (req.url === "/disposable.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(DISPOSABLE_LIST.join("\n") + "\n");
      return;
    }
    res.writeHead(req.url === "/" ? 200 : 404);
    res.end("fake dns");
  });
  return new Promise((resolve) => {
    udp.bind(port, "127.0.0.1", () => {
      web.listen(port, "127.0.0.1", () =>
        resolve(async () => {
          udp.close();
          await new Promise((r) => web.close(() => r()));
        }),
      );
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void startFakeDnsServer().then(() => {
    console.log(`fake DNS on 127.0.0.1:${FAKE_DNS_PORT} (udp) and http`);
  });
}
