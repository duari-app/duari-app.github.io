// Supabase の「Project Settings」→「API Keys」にある2つを入れてください。
// どちらも公開してよい情報です（データは Supabase 側の決まりで守られています）。
window.DUARI_CONFIG = {
  url: 'https://jmuwpmlrmclhitkivaer.supabase.co',  // 例：'https://abcdefghijk.supabase.co'
  key: 'sb_publishable_9E7h5_fX2PBck-Qor0vztQ_2_g8S2Bw',  // 例：'sb_publishable_…' または 'eyJ…'（anon public）
  vapid: 'BHTufMapVImYoKrh-CyMi7JQn7HgC77P5wjfMbawUT6JzLf5U9d9BVRzA0OFWHCWP1b8-4Ccq3-DKaLppbh8mik', // 通知用の公開鍵（公開してよい）
  movedTo: 'https://app.duari.workers.dev/', // 新しいアドレス（https://…/）。入れると、前のアドレス duari-app.github.io からひらいた人を案内する
  appUrl: '' // 空のままでよい（開いているページのアドレスを使う）
};
