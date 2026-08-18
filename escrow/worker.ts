/**
 * Cloudflare Workers + D1 Off-Chain Escrow Service
 * Solcoin Mainnet (Chain ID: 7788)
 */

export interface Env {
  DB: D1Database;
  MASTER_WALLET_ADDRESS: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    const json = (data: any, status = 200) => 
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });

    // Handle CORS preflight
    if (method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    try {
      // 1. GET /api/escrow/users
      if (method === 'GET' && path === '/api/escrow/users') {
        const { results } = await env.DB.prepare("SELECT * FROM users").all();
        return json(results);
      }

      // 2. GET /api/escrow/trades
      if (method === 'GET' && path === '/api/escrow/trades') {
        const { results } = await env.DB.prepare(`
          SELECT t.*, s.username as seller_name, b.username as buyer_name 
          FROM trades t
          LEFT JOIN users s ON t.seller_id = s.id
          LEFT JOIN users b ON t.buyer_id = b.id
          ORDER BY t.created_at DESC
        `).all();
        return json(results);
      }

      // 3. POST /api/escrow/trades/create (Atomic Escrow Lock)
      if (method === 'POST' && path === '/api/escrow/trades/create') {
        const body: any = await request.json();
        const { sellerId, amount, fiatPrice, fiatCurrency = 'KRW' } = body;
        const tradeId = 'trade-' + Math.random().toString(36).substring(2, 9);

        // Atomic batch execution on D1
        const batchRes = await env.DB.batch([
          env.DB.prepare("UPDATE users SET balance = balance - ?, locked_balance = locked_balance + ? WHERE id = ? AND balance >= ?")
                .bind(amount, amount, sellerId, amount),
          env.DB.prepare("INSERT INTO trades (id, seller_id, amount, fiat_price, fiat_currency, status) VALUES (?, ?, ?, ?, ?, 'ESCROWED')")
                .bind(tradeId, sellerId, amount, fiatPrice, fiatCurrency),
          env.DB.prepare("INSERT INTO audit_logs (user_id, type, amount, note) VALUES (?, 'ESCROW_LOCK', ?, ?)")
                .bind(sellerId, amount, `Created Escrow Trade #${tradeId}`)
        ]);

        return json({ success: true, tradeId });
      }

      // 4. POST /api/escrow/trades/pay (Mark as Paid)
      if (method === 'POST' && path === '/api/escrow/trades/pay') {
        const { tradeId, buyerId, proofUrl } = await request.json() as any;
        await env.DB.prepare("UPDATE trades SET status = 'PAID', buyer_id = ?, proof_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .bind(buyerId, proofUrl || '', tradeId).run();
        return json({ success: true });
      }

      // 5. POST /api/escrow/trades/complete (Release Escrow to Buyer)
      if (method === 'POST' && path === '/api/escrow/trades/complete') {
        const { tradeId, sellerId } = await request.json() as any;
        const trade: any = await env.DB.prepare("SELECT * FROM trades WHERE id = ?").bind(tradeId).first();
        if (!trade || trade.seller_id !== sellerId) {
          return json({ error: 'Unauthorized or trade not found' }, 400);
        }

        await env.DB.batch([
          env.DB.prepare("UPDATE users SET locked_balance = locked_balance - ? WHERE id = ? AND locked_balance >= ?")
                .bind(trade.amount, sellerId, trade.amount),
          env.DB.prepare("UPDATE users SET balance = balance + ? WHERE id = ?")
                .bind(trade.amount, trade.buyer_id),
          env.DB.prepare("UPDATE trades SET status = 'COMPLETED', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
                .bind(tradeId),
          env.DB.prepare("INSERT INTO audit_logs (user_id, type, amount, note) VALUES (?, 'ESCROW_RELEASE', ?, ?)")
                .bind(trade.buyer_id, trade.amount, `Escrow Trade #${tradeId} Completed`)
        ]);

        return json({ success: true });
      }

      // 6. Reconciliation Audit
      if (method === 'GET' && path === '/api/escrow/reconciliation') {
        const totals: any = await env.DB.prepare("SELECT SUM(balance) as total_bal, SUM(locked_balance) as total_locked FROM users").first();
        return json({
          totalOffchainLiability: (totals.total_bal || 0) + (totals.total_locked || 0),
          activeLockedEscrow: totals.total_locked || 0,
          timestamp: new Date().toISOString()
        });
      }

      return json({ error: "Endpoint not found" }, 404);
    } catch (err: any) {
      return json({ error: err.message || "Internal server error" }, 500);
    }
  }
};
