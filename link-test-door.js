/* 一時の道。試し終えたら、このファイルと site/link-test.html と、日本語の LP の読み込みを消す。

   日本語の LP のいちばん下の行を、3 秒のうちに 5 回押すと、リンクの形を試すページ（/link-test.html）へ移る。
   X の Android 版のうち、投稿を開いたまま下に置くブラウザは、投稿の中のリンクからしか出ない。
   すでにある投稿から LP を開き、そこから試すページへ行くための道（docs/site.md）。
   見た目は変えない。body の末尾で読み込む。 */
var pashacchiLinkTestDoor = (function () {
  'use strict';

  var TAPS = 5;
  var WINDOW_MS = 3000;
  var TARGET = '/link-test.html';

  // 押した時（ミリ秒）を受け取り、WINDOW_MS のうちに TAPS 回そろったら true を返す
  function tapCounter() {
    var times = [];
    return function (now) {
      times.push(now);
      times = times.filter(function (t) { return now - t <= WINDOW_MS; });
      return times.length >= TAPS;
    };
  }

  function start() {
    var line = document.querySelector('.footer small:last-of-type');
    if (!line) throw new Error('link-test-door: いちばん下の行が見つからない');
    var reached = tapCounter();
    line.addEventListener('click', function () {
      if (reached(Date.now())) location.href = TARGET;
    });
  }

  if (typeof document !== 'undefined') start();
  return { tapCounter: tapCounter, TAPS: TAPS, WINDOW_MS: WINDOW_MS, TARGET: TARGET };
})();

if (typeof module === 'object' && module && module.exports) {
  module.exports = pashacchiLinkTestDoor;
}
