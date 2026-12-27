// テスト係（test1〜test7・zagros）の入口。https://duari-test1.pages.dev/ のように、1人に1つのサイトを分ける。
// 保存したログインは「サイト」ごとに1つしか残らない。〜.duari.workers.dev は全部で1つのサイトと数えられるので、1つずつ別に数えられる pages.dev に置く（2026-12-27）
// 中身は本番の app にそのまま渡すので、本番を直せばここも同じになる。だれがログインできるかは js/base.js の SEAT が見る
export default {
  async fetch(req, env) {
    const r = await env.APP.fetch(req),
      h = new Headers(r.headers);
    h.set('x-robots-tag', 'noindex'); // 検索に出さない
    h.set('x-duari-seat', env.VER); // tools/seats.mjs が、置き直しが要るかを見る
    return new Response(r.body, { status: r.status, headers: h });
  }
};
