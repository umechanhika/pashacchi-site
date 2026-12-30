/* ストアへのリンクの書き換え。流入元の引き継ぎと、X の Android 版のアプリ内ブラウザ向けの形への書き換え。

   このサイトへのリンクに付いた utm_*（utm_source があるときだけ有効）を、
   ページ内のストアへのリンクに書き写す。どのサイトから来てインストールしたかを、
   Play Console の「ユーザー獲得」と App Store Connect の「獲得 > キャンペーン」で
   分けるため。アクセス解析（analytics.js）は LP への流入を、この引き継ぎは
   インストールまでを計測する。

   Google Play へのリンク（referrer=）:
   - utm_source / utm_medium / utm_campaign / utm_term は入口の値で上書きする。
   - utm_content は Play リンク側の値（<言語>-<位置>）をそのまま残す。
     どのボタンから Play へ行ったかは、入口がどこでも分けたいため。

   App Store へのリンク（ct=）:
   - ct を <utm_source>-<utm_content> に書き換える。utm_content が無い入口は
     <utm_source>-<utm_campaign>、どちらも無ければ <utm_source> だけにする。
   - ct は 1 つしか持てないので、書き換えたリンクではボタンの位置（<言語>-<位置>）は
     App Store Connect から見えなくなる。位置は GA の store_click の position に残る。
   - ct に「.」は入れず「-」に置き換える（utm_source=umechanhika.com は umechanhika-com）。
   - 書き換えた ct が 30 文字を超える入口では、App Store のリンクを書き換えない
     （App Store Connect で付けられる長さの上限）。リンクを作る側が 30 文字に収める。

   X の Android 版のアプリ内ブラウザ（Google Play へのリンク）:
   - 投稿を開いたまま下に置くブラウザは、https のリンクをそのまま中で開く。着くのは
     ログインしていない Web 版のストアで、インストールまで進みにくい。
   - このブラウザでは、リンクを market://details?… の形にして、Play ストアのアプリを開く。
     実機で 6 つの形を試し、アプリが開いたのはこの形だけだった（2026-12-30、docs/site.md）。
   - 行き先（id と referrer）は変えない。流入元の引き継ぎのあとに書き換える。
     utm_* の無い訪問でも書き換える。
   - 見分けは、ブラウザの名乗りに Android と TwitterAndroid の両方があること。
     ほかのブラウザでは、HTML に書いた https のリンクのまま。

   共通:
   - 受け取った utm_* は sessionStorage に置き、同じタブで言語を切り替えても
     引き継ぐ。タブを閉じれば消える。URL は触らない。アクセス解析（GA など）が
     着地 URL の utm_* で流入元を取るので、消すと解析側の計測が壊れるため。
   - utm_source の無い訪問では何もしない。リンクは HTML に書いた値のまま。
   - 値は英数字と . - _ だけを通す（. は umechanhika.com のようなドメイン名の utm_source のため）。それ以外の文字を含む値が 1 つでもあれば、
     その流入は引き継がず固定値のまま。ストアに素性の知れない文字列を
     流さないため。 */
var pashacchiStoreReferrer = (function () {
  'use strict';

  var PLAY_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term'];
  // utm_content は App Store の ct にだけ使う。Play の utm_content はボタンの位置のまま残す。
  var INBOUND_KEYS = PLAY_KEYS.concat(['utm_content']);
  var STORAGE_KEY = 'inbound-utm';
  var SAFE_VALUE = /^[A-Za-z0-9._-]+$/;
  var CAMPAIGN_TOKEN_MAX_LENGTH = 30;
  var PLAY_DETAILS_PATH = '/store/apps/details';

  // 着地 URL のクエリから入口の utm_* を読む。引き継がない訪問では null。
  function readInboundUtm(search) {
    var q = new URLSearchParams(search);
    if (!q.get('utm_source')) return null;
    var utm = {};
    var unsafe = false;
    INBOUND_KEYS.forEach(function (key) {
      var value = q.get(key);
      if (!value) return;
      if (!SAFE_VALUE.test(value)) unsafe = true;
      utm[key] = value;
    });
    return unsafe ? null : utm;
  }

  function playHref(href, utm) {
    var url = new URL(href);
    var referrer = new URLSearchParams(url.searchParams.get('referrer') || '');
    PLAY_KEYS.forEach(function (key) {
      if (utm[key]) referrer.set(key, utm[key]);
    });
    url.searchParams.set('referrer', referrer.toString());
    return url.toString();
  }

  // App Store のキャンペーン名。上限を超える入口では null。
  function campaignToken(utm) {
    var detail = utm.utm_content || utm.utm_campaign;
    var token = (detail ? utm.utm_source + '-' + detail : utm.utm_source).replace(/\./g, '-');
    return token.length > CAMPAIGN_TOKEN_MAX_LENGTH ? null : token;
  }

  function appStoreHref(href, utm) {
    var token = campaignToken(utm);
    if (token === null) return href;
    var url = new URL(href);
    url.searchParams.set('ct', token);
    return url.toString();
  }

  // X の Android 版のアプリ内ブラウザ（投稿を開いたまま下に置くもの）か
  function isXAndroidInAppBrowser(userAgent) {
    return /Android/.test(userAgent) && /TwitterAndroid/.test(userAgent);
  }

  // Play ストアのアプリを開くリンク。行き先（id と referrer）は変えない
  function playMarketHref(href) {
    var url = new URL(href);
    if (url.pathname !== PLAY_DETAILS_PATH) throw new Error('store-referrer: アプリのページでない Play のリンク: ' + href);
    return 'market://details' + url.search;
  }

  function load() {
    var fromUrl = readInboundUtm(location.search);
    if (fromUrl) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(fromUrl));
      return fromUrl;
    }
    var saved = sessionStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  }

  function start() {
    try {
      var utm = load();
      var market = isXAndroidInAppBrowser(navigator.userAgent);
      document.querySelectorAll('a[href^="https://play.google.com/"]').forEach(function (link) {
        var href = utm ? playHref(link.href, utm) : link.href;
        if (market) href = playMarketHref(href);
        if (href !== link.href) link.href = href;
      });
      if (!utm) return;
      document.querySelectorAll('a[href^="https://apps.apple.com/"]').forEach(function (link) {
        link.href = appStoreHref(link.href, utm);
      });
    } catch (e) {}
  }

  if (typeof document !== 'undefined') start();
  return {
    readInboundUtm: readInboundUtm,
    playHref: playHref,
    playMarketHref: playMarketHref,
    isXAndroidInAppBrowser: isXAndroidInAppBrowser,
    campaignToken: campaignToken,
    appStoreHref: appStoreHref,
    CAMPAIGN_TOKEN_MAX_LENGTH: CAMPAIGN_TOKEN_MAX_LENGTH,
  };
})();

if (typeof module === 'object' && module && module.exports) {
  module.exports = pashacchiStoreReferrer;
}
