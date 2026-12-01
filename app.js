import webhook from "./api/webhook.js";
import setup from "./api/setup.js";

export default async function handler(req, res) {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname === "/telegram-webhook" || pathname === "/api/webhook") {
    return webhook(req, res);
  }
  if (pathname === "/api/setup") {
    return setup(req, res);
  }
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
  res.end("Ziranek Flace Predict is online.");
}
