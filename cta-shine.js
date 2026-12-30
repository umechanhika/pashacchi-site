/* 下端のダウンロードの帯: ボタンの光の筋を、決まった場面でだけ 1 回走らせる。
   場面は 2 つ。帯が出てきたときと、料金の節が画面に入ったとき */
(function () {
  'use strict';
  var bar = document.querySelector('.float-cta');
  var price = document.querySelector('#price');
  if (!bar || !price) throw new Error('cta-shine: 帯か料金の節が見つからない');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function shine() {
    if (!bar.classList.contains('is-shown')) return;
    bar.classList.remove('is-shining');
    void bar.offsetWidth;
    bar.classList.add('is-shining');
  }

  bar.addEventListener('animationend', function (e) {
    if (e.animationName === 'float-cta-shine') bar.classList.remove('is-shining');
  });

  var shown = bar.classList.contains('is-shown');
  new MutationObserver(function () {
    var now = bar.classList.contains('is-shown');
    if (now && !shown) window.setTimeout(shine, 300);
    shown = now;
  }).observe(bar, { attributes: true, attributeFilter: ['class'] });

  new IntersectionObserver(function (entries) {
    if (entries.some(function (e) { return e.isIntersecting; })) shine();
  }, { threshold: 0.5 }).observe(price);
})();
