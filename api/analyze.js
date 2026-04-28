/**
 * Vasco Proxy — api/analyze.js
 * Vercel serverless function. Holds your DeepSeek key server-side.
 * Deploy to Vercel free tier: https://vercel.com/new
 *
 * Set environment variable in Vercel dashboard:
 *   DEEPSEEK_API_KEY = sk-...your key...
 *
 * Optional access controls (set in Vercel env vars):
 *   VASCO_SECRET    = a shared passphrase you give to trusted users
 *   ALLOWED_ORIGINS = comma-separated list of allowed origins (leave blank to allow all)
 */

export default async function handler(req, res) {
  // ── CORS ──────────────────────────────────────────────────────────────────
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
    : null;

  const origin = req.headers.origin || '';

  if (allowedOrigins) {
    if (allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      // Chrome extensions have a chrome-extension:// origin — always allow those
      if (!origin.startsWith('chrome-extension://')) {
        return res.status(403).json({ error: 'Origin not allowed' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Vasco-Secret');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // ── OPTIONAL SHARED SECRET AUTH ───────────────────────────────────────────
  const requiredSecret = process.env.VASCO_SECRET;
  if (requiredSecret) {
    const providedSecret = req.headers['x-vasco-secret'];
    if (providedSecret !== requiredSecret) {
      return res.status(401).json({ error: 'Unauthorized — invalid access key' });
    }
  }

  // ── VALIDATE REQUEST ──────────────────────────────────────────────────────
  const { messages, system, max_tokens } = req.body || {};
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  // ── CALL DEEPSEEK ─────────────────────────────────────────────────────────
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured on server' });
  }

  try {
    const deepseekRes = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        max_tokens: max_tokens || 1500,
        messages: system
          ? [{ role: 'system', content: system }, ...messages]
          : messages,
        response_format: { type: 'json_object' } // DeepSeek supports forced JSON mode
      })
    });

    if (!deepseekRes.ok) {
      const err = await deepseekRes.json().catch(() => ({}));
      return res.status(deepseekRes.status).json({
        error: err.error?.message || `DeepSeek API error: ${deepseekRes.status}`
      });
    }

    const data = await deepseekRes.json();
    // Normalize to the shape the extension expects
    const text = data.choices?.[0]?.message?.content || '';
    return res.status(200).json({ content: [{ type: 'text', text }] });

  } catch (err) {
    console.error('Proxy error:', err);
    return res.status(500).json({ error: 'Proxy request failed: ' + err.message });
  }
}
