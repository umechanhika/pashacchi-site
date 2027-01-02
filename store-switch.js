/* LP のストアボタンを、開いた端末に合わせて 1 つだけ出す。

   ヘッダー（広い画面）と下端に浮かせる帯（狭い画面）には幅が足りず、2 つのストアを並べられないため。
   - iPhone（iPod touch を含む）は App Store、Android は Google Play のボタンを出す。
   - それ以外（パソコン、iPad など）は「ダウンロード」を出し、ページ下のバッジへ送る。
     iPad はまだ対応していないので、App Store へ直接は送らない。
   HTML では 3 つのボタンのうち「ダウンロード」だけが見えている。

   下端の帯は、冒頭のバッジかページ下のバッジが全部見えている間と、フッターが少しでも見えている間は出さない。
   バッジが見えている間は同じ行き先が 2 つ並ぶだけになり、フッターでは文字を覆ってしまうため。
   バッジを「全部」で数えるのは、一部しか見えていないときに帯を隠すと、押せるボタンが画面に 1 つも無くなるため。
   背の低い画面では、最初の画面の下端に冒頭のバッジの上の端だけが見える。
   ページ下のバッジは節の一番下にあり、節の見出しを読んでいる間はまだ画面に入っていない。
   body の末尾で読み込む。 */
(function () {
  'use strict';

  var ua = navigator.userAgent;
  var os = /iPhone|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'other';
  document.querySelectorAll('[data-os]').forEach(function (button) {
    button.hidden = button.getAttribute('data-os') !== os;
  });

  var bar = document.querySelector('.float-cta');
  // whole: true は全部見えている間だけ、false は少しでも見えている間、帯を隠す
  var targets = [
    { selector: '.hero .badges', whole: true },
    { selector: '#download .badges', whole: true },
    { selector: '.footer', whole: false }
  ].map(function (target) {
    var el = document.querySelector(target.selector);
    if (!el) throw new Error('store-switch: ' + target.selector + ' が見つからない');
    return { el: el, whole: target.whole };
  });
  if (!bar) throw new Error('store-switch: .float-cta が見つからない');

  var hiding = new Set();
  function watch(target) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var hides = target.whole ? entry.intersectionRatio >= 1 : entry.isIntersecting;
        if (hides) hiding.add(target.el);
        else hiding.delete(target.el);
      });
      bar.classList.toggle('is-shown', hiding.size === 0);
    }, { threshold: target.whole ? 1 : 0 }).observe(target.el);
  }
  targets.forEach(watch);
})();
