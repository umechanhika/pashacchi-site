// アクセス解析（Google アナリティクス 4 と Microsoft Clarity）と Cookie の同意バナー。
// ID はこのファイルだけで管理し、各ページは <script async src="analytics.js"> で読み込む。
// ストアのボタン（data-store と data-position を付けた <a>）のクリックは GA の store_click イベントで送る。
// 紹介された記事へのリンク（data-coverage と data-position を付けた <a>）のクリックは coverage_click イベントで送る。
//
// 同意の扱いは、訪問者が今いる地域で分ける。地域は geo.pashacchi.com に問い合わせる
// （Cloudflare Worker。コードは cloudflare/geo/、仕組みは docs/site.md の「アクセス解析」）。
// - EEA・英国・スイス: 同意バナーを出し、「同意する」を選ぶまで解析のスクリプトは一切読み込まない。
// - それ以外: プライバシーポリシーで公表したうえで、GA4 と Clarity を最初から読み込む。
//   フッターの「Cookie の設定」から「同意しない」を選べば両方止められる。
// - 地域が分からないとき（問い合わせの失敗、不明な国コード）: 同意を求める側に倒す。
// 選んだ内容は localStorage の "cookie-consent" に "accepted" / "rejected" で残す。
// 国コードは同じタブの間だけ sessionStorage の "geo-country" に持ち、ページを移るたびに問い合わせない。
// 手元の確認（127.0.0.1 など）や GitHub Pages の既定ドメインでは、地域を問い合わせずバナーを出し、計測はしない。

// 地域の判定。ブラウザでは window.pashacchiConsent、Node のテストでは module.exports から使う。
var pashacchiConsent = (function () {
  // GDPR と同等の規律が及ぶ地域。EEA（EU 27 か国とアイスランド・リヒテンシュタイン・ノルウェー）、英国、スイス
  var CONSENT_COUNTRIES = [
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
    "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
    "IS", "LI", "NO",
    "GB", "CH"
  ];

  // 国コードが分からなければ同意を求める。"XX" は Cloudflare の「不明」
  function regionNeedsConsent(country) {
    if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country) || country === "XX") return true;
    return CONSENT_COUNTRIES.indexOf(country) !== -1;
  }

  // geo.pashacchi.com の応答本文から国コードを取り出す。形が違えば null
  function parseGeoResponse(text) {
    var body;
    try { body = JSON.parse(text); } catch (e) { return null; }
    if (!body || typeof body.country !== "string" || !/^[A-Z]{2}$/.test(body.country)) return null;
    return body.country;
  }

  // クリックされたリンクの属性から、GA に送るイベントを決める。送らないリンクは null。
  // attr は属性名を渡すと値（無ければ null）を返す関数
  function clickEvent(attr, lang) {
    if (attr("data-store")) {
      return { name: "store_click", params: { store: attr("data-store"), position: attr("data-position"), lang: lang } };
    }
    if (attr("data-coverage")) {
      return { name: "coverage_click", params: { media: attr("data-coverage"), position: attr("data-position"), lang: lang } };
    }
    return null;
  }

  return {
    clickEvent: clickEvent,
    CONSENT_COUNTRIES: CONSENT_COUNTRIES,
    regionNeedsConsent: regionNeedsConsent,
    parseGeoResponse: parseGeoResponse
  };
})();

if (typeof module === "object" && module && module.exports) {
  module.exports = pashacchiConsent;
} else (function () {
  var GA_MEASUREMENT_ID = "G-RY7BQSZDJY";
  // Clarity は空にすると読み込まない。
  var CLARITY_PROJECT_ID = "z0cuykfz1g";

  var GEO_URL = "https://geo.pashacchi.com/";
  var GEO_TIMEOUT_MS = 3000;
  var GEO_STORAGE_KEY = "geo-country";

  var STORAGE_KEY = "cookie-consent";
  var lang = document.documentElement.lang === "ja" ? "ja" : "en";
  var isProduction = location.hostname === "pashacchi.com";

  // ストアのボタンと、紹介された記事へのリンクのクリックを GA に送る。遷移は止めない。
  // GA を読み込む前は gtag が無いので何も送らない。
  document.addEventListener("click", function (ev) {
    var link = ev.target.closest("a[data-store], a[data-coverage]");
    if (!link || typeof window.gtag !== "function") return;
    var event = pashacchiConsent.clickEvent(function (name) { return link.getAttribute(name); }, lang);
    if (event) window.gtag("event", event.name, event.params);
  });
  var text = {
    en: {
      body: "We use cookies to analyze site usage and improve this site. You can change this any time under “Cookie settings” at the bottom of the page.",
      policy: "Privacy policy",
      accept: "Accept",
      reject: "Decline"
    },
    ja: {
      body: "サイトの改善のため、利用状況の解析に Cookie を使います。ページの下の「Cookie の設定」でいつでも変えられます。",
      policy: "プライバシーポリシー",
      accept: "同意する",
      reject: "同意しない"
    }
  }[lang];
  var policyHref = (lang === "ja" ? "/ja/privacy/" : "/privacy/") + "#cookies";

  function readChoice() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }
  function saveChoice(value) {
    try { localStorage.setItem(STORAGE_KEY, value); } catch (e) {}
  }

  var gaLoaded = false;
  var clarityLoaded = false;

  function loadAnalytics() {
    loadGoogleAnalytics();
    loadClarity();
  }

  // Google アナリティクス 4（gtag.js）
  function loadGoogleAnalytics() {
    if (gaLoaded || !isProduction) return;
    gaLoaded = true;
    var ga = document.createElement("script");
    ga.async = true;
    ga.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_MEASUREMENT_ID;
    document.head.appendChild(ga);
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag("js", new Date());
    gtag("config", GA_MEASUREMENT_ID);
  }

  // Microsoft Clarity
  function loadClarity() {
    if (clarityLoaded || !isProduction || !CLARITY_PROJECT_ID) return;
    clarityLoaded = true;
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    var cl = document.createElement("script");
    cl.async = true;
    cl.src = "https://www.clarity.ms/tag/" + CLARITY_PROJECT_ID;
    document.head.appendChild(cl);
  }

  // 訪問者のいる国を求める。分かれば onCountry(国コード)、分からなければ onUnknown()
  function resolveCountry(onCountry, onUnknown) {
    var cached = null;
    try { cached = sessionStorage.getItem(GEO_STORAGE_KEY); } catch (e) {}
    if (cached && /^[A-Z]{2}$/.test(cached)) { onCountry(cached); return; }
    if (typeof fetch !== "function" || typeof AbortController !== "function") { onUnknown(); return; }

    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, GEO_TIMEOUT_MS);
    fetch(GEO_URL, { signal: controller.signal, credentials: "omit", cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("geo: HTTP " + res.status);
        return res.text();
      })
      .then(function (body) {
        clearTimeout(timer);
        var country = pashacchiConsent.parseGeoResponse(body);
        if (!country) throw new Error("geo: unexpected body");
        try { sessionStorage.setItem(GEO_STORAGE_KEY, country); } catch (e) {}
        onCountry(country);
      })
      .catch(function () {
        clearTimeout(timer);
        onUnknown();
      });
  }

  // 同意を取り消したとき、解析が置いた Cookie を消し、読み込み済みのスクリプトを止めるためにページを読み直す
  function clearAnalyticsCookies() {
    var names = document.cookie.split(";").map(function (c) { return c.split("=")[0].trim(); });
    var domains = ["", location.hostname, "." + location.hostname];
    names.forEach(function (name) {
      if (!/^(_ga|_gid|_gat|_clck|_clsk|CLID|ANONCHK|MUID|SM)/.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  var banner = null;
  function showBanner() {
    if (banner) return;
    banner = document.createElement("div");
    banner.className = "cookie-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-live", "polite");
    banner.setAttribute("aria-label", text.policy);
    banner.innerHTML =
      '<div class="cookie-banner__inner">' +
        '<p class="cookie-banner__text"></p>' +
        '<div class="cookie-banner__actions">' +
          '<a class="cookie-banner__policy"></a>' +
          '<button type="button" class="btn btn--small btn--ghost" data-choice="rejected"></button>' +
          '<button type="button" class="btn btn--small" data-choice="accepted"></button>' +
        "</div>" +
      "</div>";
    banner.querySelector(".cookie-banner__text").textContent = text.body;
    var policy = banner.querySelector(".cookie-banner__policy");
    policy.textContent = text.policy;
    policy.href = policyHref;
    banner.querySelector('[data-choice="rejected"]').textContent = text.reject;
    banner.querySelector('[data-choice="accepted"]').textContent = text.accept;
    banner.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-choice]");
      if (!btn) return;
      choose(btn.getAttribute("data-choice"));
    });
    document.body.appendChild(banner);
  }
  function hideBanner() {
    if (!banner) return;
    banner.remove();
    banner = null;
  }

  function choose(value) {
    saveChoice(value);
    hideBanner();
    if (value === "accepted") {
      loadAnalytics();
    } else if (value === "rejected" && (gaLoaded || clarityLoaded)) {
      clearAnalyticsCookies();
      location.reload();
    }
  }

  function init() {
    var choice = readChoice();
    if (choice === "accepted") {
      loadAnalytics();
    } else if (choice === "rejected") {
      // 何も読み込まない
    } else if (!isProduction) {
      // 手元では地域を問い合わせない。バナーは出るが、計測はしない
      showBanner();
    } else {
      resolveCountry(function (country) {
        if (pashacchiConsent.regionNeedsConsent(country)) {
          showBanner();
        } else {
          loadAnalytics();
        }
      }, showBanner);
    }
    // フッターの「Cookie の設定」から選び直せるようにする
    document.querySelectorAll("[data-cookie-settings]").forEach(function (a) {
      a.addEventListener("click", function (ev) {
        ev.preventDefault();
        showBanner();
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
