/* LP の最初の画面で、2 つのカメラで同時に撮った写真の見本を横一列に並べ、画面の端から端まで流し続ける。
   見る人は指やトラックパッドで横に動かせる。動かしている間は手の動きに合わせ、手を止めて少し経つと自動の流れに戻る。

   帯は横にずらせる並び（overflow-x: auto）で、自動の流れはスクリプトが横の位置（scrollLeft）を少しずつ進めて作る。
   HTML には写真が 1 組だけ並んでいる。流すときは同じ組を後ろに複製し、位置を常に「2 組目の頭から 3 組目の頭の手前」の
   範囲に保つ（はみ出したら 1 組分戻す・進める。同じ絵が並んでいるので見た目は変わらない）。左右どちらにも動かせる。
   - 「動きを減らす」設定の端末では自動で流さない。指で横にずらして見る並びのままにする。
   - 止めるボタンを出す。自動で動き続けるものは利用者が止められるようにする（WCAG 2.2.2）。マウスを載せている間も止める。
   - 画面の幅が変わったら、複製の数と 1 組の幅を測り直す。
   複製した写真は読み上げない（同じ写真の説明を 2 回読ませない）。
   対象は data-hero-photos を付けた要素。body の末尾で読み込む。
   位置の計算と、いつ自動で進めるかの判断は .github/scripts/test-site.mjs でテストする。 */
var pashacchiHeroPhotos = (function () {
  'use strict';

  // 自動で流す速さ（1 秒に進む px）
  var SPEED_PX_PER_SEC = 45;
  // 手で動かすのをやめてから、自動の流れに戻るまでの時間
  var RESUME_DELAY_MS = 1200;
  // 1 コマで進める時間の上限。タブが裏から戻った直後などに大きく飛ばないようにする
  var MAX_STEP_MS = 100;

  function checkSetWidth(setWidth) {
    if (!(setWidth > 0)) throw new Error('hero-photos: 1 組の幅が測れない: ' + setWidth);
  }

  /* 組をいくつ並べるか。位置は [1 組, 2 組) の範囲に保つので、右端に見える所は最大で 2 組 + 見えている幅。
     そこまで写真が続くよう、2 組 + 見えている幅を覆う数にする。 */
  function copiesNeeded(setWidth, viewWidth) {
    checkSetWidth(setWidth);
    if (!(viewWidth >= 0)) throw new Error('hero-photos: 見えている幅が測れない: ' + viewWidth);
    return Math.ceil(viewWidth / setWidth) + 2;
  }

  // 位置を [1 組, 2 組) の範囲に戻す。どちらへ何組分はみ出していても戻す
  function wrapPosition(pos, setWidth) {
    checkSetWidth(setWidth);
    if (!isFinite(pos)) throw new Error('hero-photos: 位置が数でない: ' + pos);
    var offset = (pos - setWidth) % setWidth;
    if (offset < 0) offset += setWidth;
    return setWidth + offset;
  }

  // 自動で elapsedMs 進めたあとの位置
  function advance(pos, elapsedMs, setWidth) {
    var ms = Math.min(Math.max(elapsedMs, 0), MAX_STEP_MS);
    return wrapPosition(pos + SPEED_PX_PER_SEC * ms / 1000, setWidth);
  }

  /* 自動で進めてよいか。止めるボタン・指が触れている・マウスが載っている、のどれかがあれば進めない。
     手で動かした直後（RESUME_DELAY_MS 以内）も進めない。 */
  function shouldAdvance(state) {
    if (state.paused || state.touching || state.hovering) return false;
    return state.sinceUserScrollMs >= RESUME_DELAY_MS;
  }

  function start() {
    var box = document.querySelector('[data-hero-photos]');
    if (!box) throw new Error('hero-photos: data-hero-photos を付けた要素が見つからない');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var viewport = box.querySelector('.hero-photos__viewport');
    var track = box.querySelector('.hero-photos__track');
    var button = box.querySelector('.hero-photos__pause');
    if (!viewport || !track || !button) throw new Error('hero-photos: 帯・並び・止めるボタンのどれかが見つからない');
    var originals = Array.prototype.slice.call(track.children);
    if (originals.length < 2) throw new Error('hero-photos: 写真が 2 枚以上ない: ' + originals.length);

    function addCopy() {
      originals.forEach(function (img) {
        var copy = img.cloneNode(false);
        copy.alt = '';
        copy.setAttribute('aria-hidden', 'true');
        copy.removeAttribute('fetchpriority');
        copy.setAttribute('data-copy', '');
        track.appendChild(copy);
      });
    }

    var setWidth = 0;
    var pos = 0;
    // スクリプトが最後に置いた位置。これと違う位置になっていたら、見る人が動かしたと分かる
    var placed = 0;
    var state = { paused: false, touching: false, hovering: false, sinceUserScrollMs: Infinity };
    var lastUserScroll = -Infinity;

    function place(p) {
      pos = p;
      viewport.scrollLeft = p;
      placed = viewport.scrollLeft;
    }

    function layout() {
      // 1 組の幅 = 2 組目の先頭の位置 - 1 組目の先頭の位置（写真の間隔を含む）
      if (track.children.length === originals.length) addCopy();
      var oldSetWidth = setWidth;
      setWidth = track.children[originals.length].offsetLeft - originals[0].offsetLeft;
      var need = copiesNeeded(setWidth, viewport.clientWidth);
      while (track.children.length < need * originals.length) addCopy();
      // 初めは 2 組目の頭から。幅が変わったら、組の中での割合を保つ
      place(oldSetWidth > 0 ? setWidth + (wrapPosition(pos, oldSetWidth) - oldSetWidth) / oldSetWidth * setWidth : setWidth);
    }

    layout();

    viewport.addEventListener('scroll', function () {
      var now = viewport.scrollLeft;
      if (Math.abs(now - placed) < 1) return;
      // 見る人が動かした。範囲からはみ出したら 1 組分ずらして戻す（見た目は変わらない）
      lastUserScroll = performance.now();
      var wrapped = wrapPosition(now, setWidth);
      if (Math.abs(wrapped - now) >= 1) place(wrapped);
      else { pos = now; placed = now; }
    }, { passive: true });
    viewport.addEventListener('touchstart', function () { state.touching = true; }, { passive: true });
    viewport.addEventListener('touchend', function () { state.touching = false; lastUserScroll = performance.now(); });
    viewport.addEventListener('touchcancel', function () { state.touching = false; lastUserScroll = performance.now(); });
    viewport.addEventListener('mouseenter', function () { state.hovering = true; });
    viewport.addEventListener('mouseleave', function () { state.hovering = false; });

    var lastWidth = viewport.clientWidth;
    window.addEventListener('resize', function () {
      if (viewport.clientWidth === lastWidth) return;
      lastWidth = viewport.clientWidth;
      layout();
    });

    button.hidden = false;
    button.addEventListener('click', function () {
      state.paused = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
      button.setAttribute('aria-label', button.getAttribute(state.paused ? 'data-label-play' : 'data-label-pause'));
    });

    var lastFrame = null;
    function frame(t) {
      var elapsed = lastFrame === null ? 0 : t - lastFrame;
      lastFrame = t;
      state.sinceUserScrollMs = t - lastUserScroll;
      if (shouldAdvance(state)) place(advance(pos, elapsed, setWidth));
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  if (typeof document !== 'undefined') start();
  return {
    copiesNeeded: copiesNeeded,
    wrapPosition: wrapPosition,
    advance: advance,
    shouldAdvance: shouldAdvance,
    SPEED_PX_PER_SEC: SPEED_PX_PER_SEC,
    RESUME_DELAY_MS: RESUME_DELAY_MS,
    MAX_STEP_MS: MAX_STEP_MS,
  };
})();

if (typeof module === 'object' && module && module.exports) {
  module.exports = pashacchiHeroPhotos;
}
