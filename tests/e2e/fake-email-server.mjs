// A stand-in for Resend's API during end-to-end runs (playwright.config.ts
// points RESEND_BASE_URL here), so email features are switched on and
// exercised without any message leaving the machine. GET /sent lists what
// was "sent" (newest last) for specs that check an email went out.
// Domains (white-label phase B): POST /domains, POST /domains/:id/verify,
// GET and DELETE /domains/:id, shaped like Resend's. A spec makes a
// domain pass with POST /__domains/:name/verified (test-only control).
import { createServer } from "node:http";

const PORT = Number(process.env.FAKE_EMAIL_PORT ?? 4604);
const sent = [];
const domains = new Map();

function domainBody(d) {
  const status = d.verified ? "verified" : d.checked ? "pending" : "not_started";
  const rec = d.verified ? "verified" : d.checked ? "pending" : "not_started";
  return {
    object: "domain",
    id: d.id,
    name: d.name,
    status,
    region: "us-east-1",
    created_at: d.createdAt,
    records: [
      {
        record: "SPF",
        name: "send",
        type: "MX",
        ttl: "Auto",
        status: rec,
        value: "feedback-smtp.us-east-1.amazonses.com",
        priority: 10,
      },
      {
        record: "SPF",
        name: "send",
        type: "TXT",
        ttl: "Auto",
        status: rec,
        value: "v=spf1 include:amazonses.com ~all",
      },
      {
        record: "DKIM",
        name: "resend._domainkey",
        type: "TXT",
        ttl: "Auto",
        status: rec,
        value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDfake",
      },
    ],
  };
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (req.method === "POST" && path === "/emails") {
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        res.statusCode = 422;
        return res.end(JSON.stringify({ message: "bad json" }));
      }
      const id = `fake_${sent.length + 1}`;
      sent.push({
        id,
        from: body.from,
        to: body.to,
        subject: body.subject,
        // The plain-text part, for specs that look for a link in it.
        text: typeof body.text === "string" ? body.text.slice(0, 20000) : undefined,
        attachments: (body.attachments ?? []).map((a) => a.filename),
      });
      if (sent.length > 2000) sent.splice(0, 1000);
      return res.end(JSON.stringify({ id }));
    }
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }
    // Survey sends (P3 spec 40): the batch endpoint, with headers kept so
    // a test can find List-Unsubscribe.
    if (req.method === "POST" && path === "/emails/batch") {
      const list = Array.isArray(body) ? body : [];
      const ids = list.map((email) => {
        const id = `fake_${sent.length + 1}`;
        sent.push({
          id,
          from: email.from,
          to: email.to,
          subject: email.subject,
          text: typeof email.text === "string" ? email.text.slice(0, 20000) : undefined,
          html: typeof email.html === "string" ? email.html.slice(0, 40000) : undefined,
          headers: email.headers ?? {},
          replyTo: email.reply_to ?? email.replyTo,
          attachments: [],
        });
        return { id };
      });
      if (sent.length > 2000) sent.splice(0, 1000);
      return res.end(JSON.stringify({ data: ids }));
    }
    if (req.method === "POST" && path === "/domains") {
      const name = String(body.name ?? "");
      if ([...domains.values()].some((d) => d.name === name)) {
        res.statusCode = 403;
        return res.end(
          JSON.stringify({ message: `The ${name} domain has been registered already.` }),
        );
      }
      const d = {
        id: `dom_${domains.size + 1}_${Date.now()}`,
        name,
        verified: false,
        checked: false,
        createdAt: new Date().toISOString(),
      };
      domains.set(d.id, d);
      const created = domainBody(d);
      delete created.object;
      return res.end(JSON.stringify(created));
    }
    const control = /^\/__domains\/([^/]+)\/verified$/.exec(path);
    if (req.method === "POST" && control) {
      const d = [...domains.values()].find(
        (x) => x.name === decodeURIComponent(control[1]),
      );
      if (d) d.verified = true;
      return res.end(JSON.stringify({ ok: !!d }));
    }
    const one = /^\/domains\/([^/]+)(\/verify)?$/.exec(path);
    if (one) {
      const d = domains.get(decodeURIComponent(one[1]));
      if (!d) {
        res.statusCode = 404;
        return res.end(JSON.stringify({ message: "Domain not found" }));
      }
      if (req.method === "POST" && one[2]) {
        d.checked = true;
        return res.end(JSON.stringify({ object: "domain", id: d.id }));
      }
      if (req.method === "GET" && !one[2]) return res.end(JSON.stringify(domainBody(d)));
      if (req.method === "DELETE" && !one[2]) {
        domains.delete(d.id);
        return res.end(JSON.stringify({ object: "domain", id: d.id, deleted: true }));
      }
    }
    if (req.method === "GET" && path === "/sent") return res.end(JSON.stringify(sent));
    if (req.method === "GET" && path === "/") return res.end("{}");
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "not found" }));
  });
}).listen(PORT, "127.0.0.1");
