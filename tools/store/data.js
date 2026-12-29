// 5枚に使う画面と、そのときの見本のデータ。shot.js（Chromium）と ios-boot.js（iPhoneのシミュレーター）の両方が読む
(root => {
  const D = '2026-12-28T', Z = '+09:00';
  const bits = [['8:10', '息が白い。'], ['12:30', '学食のカレー、今日は大盛り。'], ['16:40', 'バスを1本のがしたら、夕焼けがきれいだった。']].map(([tm, body], i) => ({ id: 'b' + i, day: '2026-12-28', tm, body, photo: null }));
  const read = { ltRead: ['p-u-mio', 'p-u-sora', 'p-u-yu'], ltPlay: ['p-u-mio', 'p-u-sora', 'p-u-yu'] }, op = { 'opened-K7Q2MP': { 1: 1, 2: 1 } };
  // 名前: [にせサーバーの形, ひらく画面, 時刻, { ls: 端末に残す物, stub: にせサーバーのファイル, wait: 待つ長さ }]
  const scenes = {
    h1: [{ wrote: 1 }, 'home', D + '20:59:00' + Z, { ls: read }],
    'op-a': [{ home: 'open' }, 'home', D + '21:00:30' + Z, {}],
    letter: [{ home: 'open' }, 'home', D + '21:04:00' + Z, { ls: read }],
    today: [{ bits }, 'today', D + '18:42:00' + Z, {}],
    noteA: [{ duo: 1, me: 'u-mio' }, 'd-K7Q2MP', '2026-12-27T19:42:00' + Z, { ls: op }],
    noteB: [{ duo: 2 }, 'd-K7Q2MP', D + '18:42:00' + Z, { ls: op }],
    lm: [{ oka: 1, here: 1 }, 'lm-11111111-1111-4111-8111-111111111111', D + '15:10:00' + Z, { stub: 'stub-place.js', wait: 20000, dpr: 3 }]
  };
  const ls = { tourSeen: 1, stSeen: 1, pushAsk: 1, pushAsk2: 1, newsSeen: 1e15, ...Object.fromEntries(['d1:1', 'd2:3', 'd3:1', 'd4:1'].map(k => ['askF:' + k, 1])) };
  if (typeof module === 'object') module.exports = { scenes, ls };
  else root.STORE = { scenes, ls };
})(this);
