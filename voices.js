/* LP の「使っているご家庭では」の声を横一列に並べ、画面の端から端まで流し続ける。指やトラックパッドでも横に動かせる。
   声を 1 組ぶん複製して並べ、位置を [1 組, 2 組) の範囲に保つことで、切れ目なく流れて見える。
   カードは高さをそろえ、収まらない声はカードを押すと広がる。広げるのは 1 つだけ。
   広げて読んでいる声がある間は、自動で流さない。「動きを減らす」設定では流さず、横にずらして読む並びのままにする。 */
var pashacchiVoices = (function () {
  'use strict';

  // 自動で流す速さ（1 秒に進む px）
  var SPEED_PX_PER_SEC = 45;
  // 手で動かすのをやめてから、自動の流れに戻るまでの時間
  var RESUME_DELAY_MS = 1200;
  // 1 コマで進める時間の上限。タブが裏から戻った直後などに大きく飛ばないようにする
  var MAX_STEP_MS = 100;

  function checkSetWidth(setWidth) {
    if (!(setWidth > 0)) throw new Error('voices: 1 組の幅が測れない: ' + setWidth);
  }

  /* 組をいくつ並べるか。位置は [1 組, 2 組) の範囲に保つので、右端に見える所は最大で 2 組 + 見えている幅。
     そこまで声が続くよう、2 組 + 見えている幅を覆う数にする。 */
  function copiesNeeded(setWidth, viewWidth) {
    checkSetWidth(setWidth);
    if (!(viewWidth >= 0)) throw new Error('voices: 見えている幅が測れない: ' + viewWidth);
    return Math.ceil(viewWidth / setWidth) + 2;
  }

  // 位置を [1 組, 2 組) の範囲に戻す。どちらへ何組分はみ出していても戻す
  function wrapPosition(pos, setWidth) {
    checkSetWidth(setWidth);
    if (!isFinite(pos)) throw new Error('voices: 位置が数でない: ' + pos);
    var offset = (pos - setWidth) % setWidth;
    if (offset < 0) offset += setWidth;
    return setWidth + offset;
  }

  // 自動で elapsedMs 進めたあとの位置
  function advance(pos, elapsedMs, setWidth) {
    var ms = Math.min(Math.max(elapsedMs, 0), MAX_STEP_MS);
    return wrapPosition(pos + SPEED_PX_PER_SEC * ms / 1000, setWidth);
  }

  /* マウスが帯に載っているか。マウスの出入りだけで決め、指やペンの出入りでは変えない。
     スマホのブラウザは、タップしたときに「載った」ことだけを知らせ、別の場所を触るまで「離れた」を知らせない。
     指の出入りまで数えると、カードをタップしたあと、ずっと載ったままの扱いになって流れに戻らない。 */
  function hoverAfter(eventType, pointerType, hovering) {
    if (pointerType !== 'mouse') return hovering;
    return eventType === 'pointerenter';
  }

  /* キーボードで、帯の中のリンクやボタンに入っているか。そのときどきのフォーカスの位置で決める。
     タップやクリックで入ったフォーカスは数えない（:focus-visible に当たらない）。
     押したボタンが隠れてもフォーカスが外れた知らせは来ないことがあり、知らせを待つと流れに戻らないため。 */
  function keyboardFocusInside(viewport, active) {
    return !!active && active !== viewport && viewport.contains(active) && active.matches(':focus-visible');
  }

  /* 自動で進めてよいか。指が触れている・マウスが載っている・キーボードで中のリンクやボタンに入っている・
     広げて読んでいる声がある、のどれかがあれば進めない。手で動かした直後（RESUME_DELAY_MS 以内）も進めない。 */
  function shouldAdvance(state) {
    if (state.touching || state.hovering || state.focused || state.reading) return false;
    return state.sinceUserScrollMs >= RESUME_DELAY_MS;
  }

  /* カードを押したあと、広げておく声の番号（組の中での番号。-1 は「どれも広げない」）。
     広げてある声をもう一度押すと閉じ、別の声を押すとそちらに替わる。広げるのは 1 つだけ。 */
  function nextOpenIndex(pressed, openIndex) {
    return pressed === openIndex ? -1 : pressed;
  }

  /* 並びの position 番目のカードの見せ方。複製した同じ声（count 個おき）は、元の声と同じ見せ方にする。
     収まっている声（long でない）は広げず、ボタンも出さない。 */
  function cardView(position, count, openIndex, long) {
    if (!(count > 0)) throw new Error('voices: 1 組の声の数が正しくない: ' + count);
    var isOpen = long && position % count === openIndex;
    return { open: isOpen, moreHidden: !long || isOpen, closeHidden: !isOpen };
  }

  function start() {
    var box = document.querySelector('[data-voices]');
    if (!box) throw new Error('voices: data-voices を付けた要素が見つからない');
    var viewport = box.querySelector('.voices-band__viewport');
    var track = box.querySelector('.voices-band__track');
    if (!viewport || !track) throw new Error('voices: 帯か並びが見つからない');
    var originals = Array.prototype.slice.call(track.children);
    var count = originals.length;
    if (count < 2) throw new Error('voices: 声が 2 つ以上ない: ' + count);
    var state = { touching: false, hovering: false, focused: false, reading: false, sinceUserScrollMs: Infinity };

    // 広げてある声（組の中での番号）。広げるのは 1 つだけ
    var openIndex = -1;

    function parts(card) {
      var quote = card.querySelector('.voice__quote');
      var more = card.querySelector('[data-more]');
      var close = card.querySelector('[data-close]');
      if (!quote || !more || !close) throw new Error('voices: 声の文・広げるボタン・閉じるボタンのどれかが見つからない');
      return { quote: quote, more: more, close: close };
    }

    /* 収まらない声を見つける。たたんだ高さで測るので、測る間だけ動きを止めて全部たたむ */
    function measure() {
      track.classList.add('is-measuring');
      Array.prototype.forEach.call(track.children, function (card) {
        var p = parts(card);
        card.classList.remove('is-open');
        card.classList.toggle('is-long', p.quote.scrollHeight > p.quote.clientHeight + 1);
      });
      void track.offsetHeight;
      track.classList.remove('is-measuring');
      fold();
    }

    /* 広げた・たたんだを、複製した同じ声にもそろえる */
    function fold() {
      Array.prototype.forEach.call(track.children, function (card, i) {
        var p = parts(card);
        var view = cardView(i, count, openIndex, card.classList.contains('is-long'));
        card.classList.toggle('is-open', view.open);
        p.more.hidden = view.moreHidden;
        p.close.hidden = view.closeHidden;
        p.more.setAttribute('aria-expanded', view.open ? 'true' : 'false');
        if (!view.open) p.quote.scrollTop = 0;
      });
      state.reading = openIndex >= 0;
    }

    // 広げた声を帯の真ん中へ寄せる。centerOn は帯を流す用意ができてから入る
    var centerOn = null;

    /* 収まらない声は、カードのどこを押しても広がり、もう一度押すと閉じる。出どころへのリンクは、そのままリンクとして働く */
    track.addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      var card = e.target.closest('.voice');
      if (!card || !card.classList.contains('is-long')) return;
      var i = Array.prototype.indexOf.call(track.children, card) % count;
      openIndex = nextOpenIndex(i, openIndex);
      fold();
      if (openIndex >= 0 && centerOn) centerOn(card);
    });

    measure();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    function addCopy() {
      originals.forEach(function (card) {
        var copy = card.cloneNode(true);
        copy.setAttribute('data-copy', '');
        // 複製は見た目をつなぐためのもの。同じ声を何度も読み上げず、キーボードでも何度も通らないようにする
        copy.setAttribute('aria-hidden', 'true');
        Array.prototype.forEach.call(copy.querySelectorAll('a, button'), function (el) { el.setAttribute('tabindex', '-1'); });
        track.appendChild(copy);
      });
    }

    var setWidth = 0;
    var pos = 0;
    // スクリプトが最後に置いた位置。これと違う位置になっていたら、見る人が動かしたと分かる
    var placed = 0;
    var lastUserScroll = -Infinity;

    function place(p) {
      pos = p;
      viewport.scrollLeft = p;
      placed = viewport.scrollLeft;
    }

    function layout() {
      if (track.children.length === count) addCopy();
      var oldSetWidth = setWidth;
      setWidth = track.children[count].offsetLeft - originals[0].offsetLeft;
      var need = copiesNeeded(setWidth, viewport.clientWidth);
      while (track.children.length < need * count) addCopy();
      measure();
      place(oldSetWidth > 0 ? setWidth + (wrapPosition(pos, oldSetWidth) - oldSetWidth) / oldSetWidth * setWidth : setWidth);
    }

    layout();

    /* 広げた声を、0.3 秒かけて帯の真ん中に寄せる */
    centerOn = function (card) {
      var from = pos;
      var to = card.offsetLeft - (viewport.clientWidth - card.offsetWidth) / 2;
      var began = null;
      function step(t) {
        if (began === null) began = t;
        var r = Math.min(1, (t - began) / 300);
        place(from + (to - from) * (1 - Math.pow(1 - r, 3)));
        if (r < 1) window.requestAnimationFrame(step);
        else place(wrapPosition(pos, setWidth));
      }
      window.requestAnimationFrame(step);
    };

    viewport.addEventListener('scroll', function () {
      var now = viewport.scrollLeft;
      if (Math.abs(now - placed) < 1) return;
      lastUserScroll = performance.now();
      var wrapped = wrapPosition(now, setWidth);
      if (Math.abs(wrapped - now) >= 1) place(wrapped);
      else { pos = now; placed = now; }
    }, { passive: true });
    viewport.addEventListener('touchstart', function () { state.touching = true; }, { passive: true });
    viewport.addEventListener('touchend', function () { state.touching = false; lastUserScroll = performance.now(); });
    viewport.addEventListener('touchcancel', function () { state.touching = false; lastUserScroll = performance.now(); });
    ['pointerenter', 'pointerleave'].forEach(function (type) {
      viewport.addEventListener(type, function (e) { state.hovering = hoverAfter(type, e.pointerType, state.hovering); });
    });

    var lastWidth = viewport.clientWidth;
    window.addEventListener('resize', function () {
      if (viewport.clientWidth === lastWidth) return;
      lastWidth = viewport.clientWidth;
      layout();
    });

    var lastFrame = null;
    function frame(t) {
      var elapsed = lastFrame === null ? 0 : t - lastFrame;
      lastFrame = t;
      state.sinceUserScrollMs = t - lastUserScroll;
      state.focused = keyboardFocusInside(viewport, document.activeElement);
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
    hoverAfter: hoverAfter,
    keyboardFocusInside: keyboardFocusInside,
    nextOpenIndex: nextOpenIndex,
    cardView: cardView,
    SPEED_PX_PER_SEC: SPEED_PX_PER_SEC,
    RESUME_DELAY_MS: RESUME_DELAY_MS,
    MAX_STEP_MS: MAX_STEP_MS,
  };
})();

if (typeof module === 'object' && module && module.exports) {
  module.exports = pashacchiVoices;
}
