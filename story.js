/* LP の「作った理由」を、声の下のリンクを押すと開く <dialog> で読めるようにする。閉じるのは右上のバツ・いちばん下の「閉じる」・まわりの余白・Esc。
   閉じるときは、消える動きが終わってから閉じる */
(function () {
  'use strict';
  var dialog = document.querySelector('[data-story]');
  var opener = document.querySelector('[data-story-open]');
  // 閉じるボタンは 2 つ。右上のバツ（読んでいる途中で閉じる）と、いちばん下の「閉じる」（読み終えて閉じる）
  var closers = document.querySelectorAll('[data-story-close]');
  if (!dialog || !opener || closers.length !== 2) throw new Error('story: ダイアログ・開くリンク・閉じるボタン 2 つのどれかが見つからない');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  function shut() {
    if (!dialog.open || dialog.classList.contains('is-closing')) return;
    if (still.matches) { dialog.close(); return; }
    dialog.classList.add('is-closing');
  }

  dialog.addEventListener('animationend', function (e) {
    if (e.target !== dialog || e.animationName !== 'story-out') return;
    dialog.classList.remove('is-closing');
    dialog.close();
  });

  opener.addEventListener('click', function () { dialog.showModal(); dialog.scrollTop = 0; });
  Array.prototype.forEach.call(closers, function (closer) { closer.addEventListener('click', shut); });
  // まわりの余白を押したときは、押された要素が <dialog> 自身になる
  dialog.addEventListener('click', function (e) { if (e.target === dialog) shut(); });
  // Esc でも、消える動きを通す
  dialog.addEventListener('cancel', function (e) { e.preventDefault(); shut(); });
})();
