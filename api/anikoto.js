export default async function handler(req, res) {
  const { path = "" } = req.query;
  const cleanPath = String(path).replace(/^\/+/, "");
  const targetUrl = `https://anikotoapi.site/${cleanPath}`;

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json"
      }
    });

    const text = await upstream.text();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");
    res.status(upstream.status).send(text);
  } catch (err) {
    res.status(502).json({ error: "Upstream Anikoto request failed", details: err.message });
  }
}
