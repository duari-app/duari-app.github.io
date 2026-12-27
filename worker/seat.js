// テスト係（test1〜test7）の入口。https://test1.duari.workers.dev/ のように、1人に1つのアドレスを分ける。
// 保存したログインはアドレスごとに1つしか残らないため（2026-12-27）。中身は本番の app にそのまま渡すので、本番を直せばここも同じになる。
// だれがログインできるかは js/base.js の SEAT が見る
export default {
  async fetch(req, env) {
    const r = await env.APP.fetch(req),
      h = new Headers(r.headers);
    h.set('x-robots-tag', 'noindex'); // 検索に出さない
    h.set('x-duari-seat', env.VER); // tools/seats.mjs が、置き直しが要るかを見る
    return new Response(r.body, { status: r.status, headers: h });
  }
};
