/*!
 * HARMONIZER landing widget for paid and free products.
 * Embed: <script src="https://zamkovoi.yoga/hz/widget.js" data-id="WIDGET_ID" data-lang="auto" data-api="https://zamkovoi.yoga/hz" async></script>
 *   data-lang: ru | en | de | fr | it | es | pt | nl | auto (browser language; widget main language if no translation).
 *   data-flow: consultation checks that the endpoint returns the matching two-step configuration.
 *   data-api: base URL of the widget API (origin, optionally with a path prefix).
 *     Legacy embeds without data-api use the script's own origin.
 * The config is fetched from data-api first; if that path fails the script
 * retries independent fallbacks (Supabase edge proxy, direct Vercel) so a
 * REG.RU → Vercel hiccup does not leave the landing page without a form.
 * Each <script> renders its own independent form right where it stands.
 * After YooKassa, the return URL has ?hz_paid=<widgetId>. That load shows
 * the thank-you text and drops the parameter, so a refresh shows the form.
 * An unpaid return has ?hz_unpaid=<widgetId>: the form is shown with a notice.
 */
(function () {
  "use strict";

  var LOCALES = ["ru", "en", "de", "fr", "it", "es", "pt", "nl"];
  var WIDGET_SCRIPT_VERSION = 2026123101;
  var counter = 0;
  /** Shared by every copy of this script on the page. Not kept after reload. */
  var PAID_RETURN_SLOT = "__hzPaidReturnId";

  /**
   * Remember ?hz_paid= for this document only, then remove it from the address.
   * A later script on the same page reads the same id; a refresh does not.
   */
  function consumePaidReturn() {
    if (Object.prototype.hasOwnProperty.call(window, PAID_RETURN_SLOT)) {
      return window[PAID_RETURN_SLOT];
    }
    var id = null;
    try {
      var url = new URL(window.location.href);
      var raw = url.searchParams.get("hz_paid");
      if (raw) {
        id = raw;
        url.searchParams.delete("hz_paid");
        if (window.history && typeof window.history.replaceState === "function") {
          window.history.replaceState(window.history.state, "", url.toString());
        }
      }
    } catch (e) {
      id = null;
    }
    try {
      window[PAID_RETURN_SLOT] = id;
    } catch (e2) {
      /* this load still uses `id` */
    }
    return id;
  }

  var returnPaidId = consumePaidReturn();

  var UNPAID_RETURN_SLOT = "__hzUnpaidReturnId";

  /** Same as hz_paid, for ?hz_unpaid=: the payment did not go through. */
  function consumeUnpaidReturn() {
    if (Object.prototype.hasOwnProperty.call(window, UNPAID_RETURN_SLOT)) {
      return window[UNPAID_RETURN_SLOT];
    }
    var id = null;
    try {
      var url = new URL(window.location.href);
      var raw = url.searchParams.get("hz_unpaid");
      if (raw) {
        id = raw;
        url.searchParams.delete("hz_unpaid");
        if (window.history && typeof window.history.replaceState === "function") {
          window.history.replaceState(window.history.state, "", url.toString());
        }
      }
    } catch (e) {
      id = null;
    }
    try {
      window[UNPAID_RETURN_SLOT] = id;
    } catch (e2) {
      /* this load still uses `id` */
    }
    return id;
  }

  var returnUnpaidId = consumeUnpaidReturn();

  /**
   * Independent fallback API bases, tried after data-api (or the script origin):
   * 1) Supabase edge function — a second path that does not depend on the
   *    REG.RU shared-hosting proxy or its throttled RU → Vercel leg;
   * 2) direct Vercel — works everywhere except networks that block Vercel.
   */
  var FALLBACK_API_BASES = [
    "https://vsdmphhczmcgfrvbwodp.supabase.co/functions/v1/hz-proxy",
    "https://harmonizer-ten.vercel.app",
  ];

  /** Per-origin timeouts and the background retry cadence for the config. */
  var CONFIG_TIMEOUT_MS = 8000;
  var CONFIG_HEDGE_MS = 1500;
  var CHECKOUT_TIMEOUT_MS = 25000;
  var LOAD_RETRY_MS = 20000;

  /** Plate text when no API base answered at all (config unreachable). Eight locales. */
  var LOAD_FAIL_TEXTS = {
    ru: "Форма оплаты временно не загрузилась. Мы продолжаем пробовать — обновите страницу через минуту или напишите на sergei@zamkovoi.yoga",
    en: "The payment form has not loaded yet. We keep retrying — refresh the page in a minute or email sergei@zamkovoi.yoga",
    de: "Das Zahlungsformular konnte noch nicht geladen werden. Wir versuchen es weiter — aktualisieren Sie die Seite in einer Minute oder schreiben Sie an sergei@zamkovoi.yoga",
    fr: "Le formulaire de paiement n'a pas pu se charger. Nous réessayons — actualisez la page dans une minute ou écrivez à sergei@zamkovoi.yoga",
    it: "Il modulo di pagamento non si è caricato. Continuiamo a provare — aggiorna la pagina tra un minuto o scrivi a sergei@zamkovoi.yoga",
    es: "El formulario de pago no se ha cargado. Seguimos intentándolo — actualiza la página en un minuto o escribe a sergei@zamkovoi.yoga",
    pt: "O formulário de pagamento não carregou. Continuamos a tentar — atualize a página dentro de um minuto ou escreva para sergei@zamkovoi.yoga",
    nl: "Het betaalformulier is nog niet geladen. We blijven het proberen — vernieuw de pagina over een minuut of schrijf naar sergei@zamkovoi.yoga",
  };

  var LOAD_FAIL_CSS = [
    ":host{display:block;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;}",
    ".hz-loadfail{background:#fff7ed;color:#9a3412;border:1px solid #fdba74;border-radius:10px;",
    "padding:12px 14px;font-size:15px;line-height:1.45;text-align:left;}",
  ].join("");


  function pickLocale(dataLang) {
    var raw = String(dataLang || "").trim().toLowerCase();
    if (raw && raw !== "auto") {
      var s = raw.slice(0, 2);
      return LOCALES.indexOf(s) >= 0 ? s : "";
    }
    var langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""]);
    for (var i = 0; i < langs.length; i++) {
      var short = String(langs[i] || "").trim().toLowerCase().slice(0, 2);
      if (LOCALES.indexOf(short) >= 0) return short;
    }
    return "";
  }

  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (e) {
      return "";
    }
  }

  function formatPrice(price, locale) {
    if (!price) return "";
    var whole = Math.round(price.amount) === price.amount;
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: price.currency,
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: whole ? 0 : 2,
      }).format(price.amount);
    } catch (e) {
      return price.amount + " " + price.currency;
    }
  }

  function newRequestId() {
    var crypto = window.crypto;
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    var bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.from(bytes, function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "text") node.textContent = v;
        else if (k === "className") node.className = v;
        else node.setAttribute(k, v === true ? "" : v);
      }
    }
    (children || []).forEach(function (c) {
      if (c) node.appendChild(c);
    });
    return node;
  }

  function multiline(text, className) {
    var p = el("div", { className: className });
    String(text).split("\n").forEach(function (line, i) {
      if (i) p.appendChild(document.createElement("br"));
      p.appendChild(document.createTextNode(line));
    });
    return p;
  }

  function css(style) {
    var font = style.fontFamily === "inherit" ? "inherit" : style.fontFamily;
    var border = style.borderWidth > 0 ? style.borderWidth + "px solid " + style.borderColor : "none";
    return [
      ":host{display:block;font-family:" + font + ";}",
      "*{box-sizing:border-box;}",
      ".card{margin:0 auto;max-width:" + style.maxWidth + "px;background:" + style.background + ";color:" + style.textColor + ";",
      "border:" + border + ";border-radius:" + style.radius + "px;",
      "padding:" + style.paddingTop + "px " + style.paddingX + "px " + style.paddingBottom + "px;",
      "font-size:" + style.fontSize + "px;line-height:1.45;text-align:" + style.align + ";--hz-recorder-caption-size:.82em;}",
      ".card>*+*{margin-top:14px;}",
      ".title{font-size:" + style.titleSize + "px;font-weight:700;line-height:1.2;margin:0;}",
      ".text,.footer{white-space:normal;}",
      ".footer{font-size:0.82em;opacity:0.75;}",
      ".methods{display:inline-flex;flex-direction:column;gap:2px;text-align:left;}",
      ".method{display:flex;align-items:center;gap:10px;padding:5px 2px;cursor:pointer;}",
      ".method.on{font-weight:600;}",
      ".method input{accent-color:" + style.accentColor + ";margin:0;width:18px;height:18px;flex:none;}",
      ".price{font-size:1.5em;font-weight:700;}",
      ".price small{font-size:0.6em;font-weight:400;opacity:.75;margin-left:6px;}",
      ".question{border:0;padding:0;margin:0;min-width:0}.question>*+*{margin-top:14px}",
      ".question-status{padding:.55em .75em;border-radius:.6em;background:#000;color:#fff;",
      "font-size:var(--hz-recorder-caption-size);font-weight:400;line-height:1.25}",
      ".question-status:empty{display:none}.question textarea{resize:none;min-height:8em}",
      ".question-content{display:grid;position:relative}.question-content>*{grid-area:1/1;min-width:0}",
      ".mic-notice{position:absolute;z-index:1;bottom:.6em;left:50%;transform:translateX(-50%);",
      "width:max-content;max-width:100%;padding:.55em .75em;border-radius:.6em;background:#1f2937;color:#fff;",
      "font:inherit;font-size:.85em;line-height:1.35;text-align:center;pointer-events:none;overflow-wrap:anywhere}",
      ".mic-notice:empty{display:none}",
      ".question-inactive{visibility:hidden;pointer-events:none}",
      ".question-input{display:grid;grid-template-columns:minmax(0,1fr) minmax(4.5em,30%);gap:.8em;align-items:stretch}",
      ".mic-host{--hz-accent:" + style.accentColor + ";--hz-on-accent:" + style.buttonTextColor + "}",
      ".field{display:block;width:100%;padding:12px 14px;font:inherit;color:#1f2937;background:#fff;",
      "border:1px solid rgba(127,127,127,.45);border-radius:" + style.controlRadius + "px;outline:none;}",
      ".field:focus{border-color:" + style.accentColor + ";box-shadow:0 0 0 1px " + style.accentColor + ";}",
      "input.field.bad{border-color:#dc2626;}",
      "button.pay{display:block;width:100%;padding:14px 16px;font:inherit;font-weight:600;cursor:pointer;",
      "background:" + style.accentColor + ";color:" + style.buttonTextColor + ";border:none;border-radius:" + style.controlRadius + "px;}",
      "button.pay[disabled]{opacity:.65;cursor:default;}",
      "button.pay.busy[disabled]{opacity:.9;cursor:progress;}",
      "button.pay.busy::before{content:'';display:inline-block;width:1em;height:1em;margin-right:.55em;vertical-align:-.15em;",
      "border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:hz-spin .7s linear infinite;}",
      "@keyframes hz-spin{to{transform:rotate(360deg);}}",
      // Own light plate: the message stays readable on any card color the author picks.
      ".err{background:#fff7ed;color:#9a3412;border:1px solid #fdba74;border-radius:" + style.controlRadius + "px;",
      "padding:10px 12px;font-size:.88em;line-height:1.4;text-align:left;}",
      ".hp{position:absolute!important;left:-10000px!important;width:1px;height:1px;overflow:hidden;}",
      ".thanks .title{margin-bottom:4px;}",
    ].join("");
  }

  /** Apple Pay is offered only where the browser says the device can pay with it. */
  function applePayAvailable() {
    try {
      return !!(window.ApplePaySession && window.ApplePaySession.canMakePayments());
    } catch (e) {
      return false;
    }
  }

  /** How long the Russian payment form may take to open before we suspect a VPN. */
  var STALL_MS = 15000;

  var ERROR_TEXT = {
    invalid_email: "errEmail",
    invalid_name: "errName",
    email_rejected: "errEmailRejected",
    already_active: "errAlreadyActive",
    unavailable: "errUnavailable",
  };

  /**
   * Render a widget into `host` from config data (shape of GET /api/widget/:id).
   * opts.preview — admin preview: no submit, no thank-you redirect logic.
   * opts.apiBases — ordered API bases for checkout (preferred first); a lone
   * opts.apiBase is accepted for compatibility and wrapped into a one-item list.
   * opts.thanks — render the thank-you state;
   * opts.unpaid — show the "payment not completed" notice above the button.
   */
  function render(host, data, opts) {
    opts = opts || {};
    if (host.__hzDispose) host.__hzDispose();
    var alive = true;
    var disposeStep;
    var bases = opts.apiBases && opts.apiBases.length ? opts.apiBases : (opts.apiBase ? [opts.apiBase] : []);
    function isCurrent() { return alive && host.isConnected !== false; }
    function dispose() {
      alive = false;
      if (stallTimer) clearTimeout(stallTimer);
      if (disposeStep) { disposeStep(); disposeStep = null; }
      if (window.removeEventListener) {
        window.removeEventListener("pagehide", hide);
        window.removeEventListener("pageshow", restore);
      }
    }
    host.__hzDispose = dispose;
    function hide(ev) {
      if (!data.consultation || opts.preview) return;
      alive = false;
      if (disposeStep) { disposeStep(); disposeStep = null; }
      root.replaceChildren();
      if (!ev.persisted) dispose();
    }
    function restore(ev) {
      if (!ev.persisted) return;
      if (data.consultation) {
        render(host, data, Object.assign({}, opts, {
          resume: opts.credentials || opts.resume, credentials: null, contact: null,
        }));
      } else setBusy(false);
    }
    var root = host.shadowRoot || host.attachShadow({ mode: "open" });
    while (root.firstChild) root.removeChild(root.firstChild);
    var t = data.texts || {};
    var style = data.style || {};
    root.appendChild(el("style", { text: css(style) }));
    var card = el("div", { className: "card", lang: data.locale || "ru" });
    root.appendChild(card);

    var free = data.kind === "free";
    if (opts.thanks && (!free || opts.preview || opts.received)) {
      card.className += " thanks";
      card.appendChild(el("div", { className: "title", text: t.thanksTitle }));
      card.appendChild(multiline(t.thanksBody, "text"));
      if (free && t.retryLabel && !opts.preview) {
        var again = el("button", { type: "button", className: "footer", text: t.retryLabel });
        again.style.cssText = "background:none;border:0;text-decoration:underline;cursor:pointer";
        again.addEventListener("click", function () {
          render(host, data, Object.assign({}, opts, { received: false, thanks: false }));
        });
        card.appendChild(again);
      }
      return;
    }

    if (!data.available && !opts.preview) {
      card.appendChild(el("div", { className: "text", text: t.errUnavailable }));
      return;
    }

    if (!opts.preview && window.addEventListener) {
      window.addEventListener("pagehide", hide);
      window.addEventListener("pageshow", restore);
    }
    if (data.consultation && !opts.credentials && !(opts.preview && opts.previewStep === "payment")) {
      disposeStep = consultationStep(card, data, opts, bases, isCurrent, function (credentials, contact) {
        render(host, data, Object.assign({}, opts, { credentials: credentials, contact: contact }));
      });
      return dispose;
    }

    var uid = "hz" + ++counter;
    var methods = data.methods || [];
    var state = { method: data.defaultMethod || methods[0] || null, via: null };
    // One row per way to pay. The international gateway also takes PayPal and,
    // for one-time products on Apple devices, Apple Pay (same price as the card).
    var options = [];
    methods.forEach(function (m) {
      if (m === "ru") {
        options.push({ method: "ru", via: null, label: t.methodRu });
        return;
      }
      options.push({ method: m, via: null, label: t.methodInt });
      if (data.kind !== "subscription" && applePayAvailable()) {
        options.push({ method: m, via: "applepay", label: "Apple Pay" });
      }
      options.push({ method: m, via: "paypal", label: "PayPal" });
    });
    if (data.paymentMode !== "choice") {
      options = options.filter(function (o) {
        return o.method === state.method;
      });
    }
    var showChoice = options.length > 1;
    var priceNode = null;
    var radioRows = [];
    var nameInput = null;
    var emailInput = el("input", {
      className: "field",
      type: "email",
      name: "email",
      autocomplete: "email",
      inputmode: "email",
      placeholder: t.emailPlaceholder,
      "aria-label": t.emailPlaceholder,
      required: true,
    });
    var button = el("button", { className: "pay", type: "submit", text: t.button });
    var errNode = el("div", { className: "err", role: "alert" });
    errNode.style.display = "none";

    function updatePrice() {
      if (!priceNode) return;
      while (priceNode.firstChild) priceNode.removeChild(priceNode.firstChild);
      var price = state.method && data.prices ? data.prices[state.method] : null;
      priceNode.appendChild(document.createTextNode(formatPrice(price, data.locale)));
      if (price && data.kind === "subscription") {
        priceNode.appendChild(el("small", { text: t.perMonth }));
      }
      radioRows.forEach(function (row) {
        var on = row.option.method === state.method && row.option.via === state.via;
        row.node.className = "method" + (on ? " on" : "");
      });
    }

    /** Creating the invoice takes several seconds: the button spins until the payment form opens. */
    var stallTimer = null;
    function setBusy(on) {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      button.disabled = on;
      button.textContent = on ? t.processing : t.button;
      button.className = on ? "pay busy" : "pay";
    }

    function showError(text) {
      errNode.textContent = text || "";
      errNode.style.display = text ? "" : "none";
    }

    var elements = data.elements || [];
    elements.forEach(function (item) {
      if (!item.visible) return;
      switch (item.type) {
        case "title":
          if (t.title) card.appendChild(el("div", { className: "title", text: t.title }));
          break;
        case "text":
          if (t.text) card.appendChild(multiline(t.text, "text"));
          break;
        case "method":
          if (!showChoice) break;
          var group = el("div", { className: "methods", role: "radiogroup" });
          options.forEach(function (o, i) {
            var input = el("input", {
              type: "radio",
              name: uid + "-method",
              value: o.method + (o.via ? ":" + o.via : ""),
              checked: o.method === state.method && o.via === state.via,
            });
            input.addEventListener("change", function () {
              state.method = o.method;
              state.via = o.via;
              updatePrice();
            });
            var row = el("label", { className: "method" }, [input, el("span", { text: o.label })]);
            radioRows.push({ option: o, node: row });
            group.appendChild(row);
          });
          card.appendChild(group);
          break;
        case "price":
          priceNode = el("div", { className: "price" });
          card.appendChild(priceNode);
          break;
        case "name":
          nameInput = el("input", {
            className: "field",
            type: "text",
            name: "name",
            autocomplete: "name",
            placeholder: t.namePlaceholder,
            "aria-label": t.namePlaceholder,
          });
          card.appendChild(nameInput);
          break;
        case "email":
          card.appendChild(emailInput);
          break;
        case "button":
          if (free && t.notice) card.appendChild(el("div", { className: "footer", text: t.notice }));
          card.appendChild(errNode);
          card.appendChild(button);
          break;
        case "footer":
          if (t.footer) card.appendChild(multiline(t.footer, "footer"));
          break;
      }
    });
    var honeypot = el("input", { className: "hp", type: "text", name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
    card.appendChild(honeypot);
    if (opts.contact) {
      if (nameInput) nameInput.value = opts.contact.name || "";
      emailInput.value = opts.contact.email || "";
    }
    updatePrice();

    var submission = 0;
    function submit(ev) {
      if (ev) ev.preventDefault();
      if (opts.preview || !isCurrent() || button.disabled) return;
      showError("");
      var name = nameInput ? nameInput.value.trim() : "";
      var email = emailInput.value.trim();
      if (nameInput) nameInput.classList.remove("bad");
      emailInput.classList.remove("bad");
      if (nameInput && data.requireName && !name) {
        nameInput.classList.add("bad");
        showError(t.errName);
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailInput.classList.add("bad");
        showError(t.errEmail);
        return;
      }
      if (!free && !state.method) {
        showError(t.errUnavailable);
        return;
      }
      var checkoutAttemptId;
      try { if (free || opts.credentials) checkoutAttemptId = newRequestId(); }
      catch (_) { showError(t.errGeneric); return; }
      setBusy(true);
      var sequence = ++submission;
      function currentSubmission() { return isCurrent() && submission === sequence; }
      var method = free ? "free" : state.method;
      var via = state.via;
      // The Russian payment form does not open through most VPNs: the browser keeps
      // waiting and this page stays. Give the buyer the button back with a hint.
      if (method === "ru") {
        stallTimer = setTimeout(function () {
          stallTimer = null;
          setBusy(false);
          showError(t.errVpn || t.errGeneric);
        }, STALL_MS);
      }
      // Invoice creation goes to the base that served the config first; a network
      // error or a 5xx there silently moves to the next independent base.

      var freeDeadline = Date.now() + 27000;
      function sendCheckout(pos) {
        if (!currentSubmission()) return;
        var base = bases[pos];
        if (!base) {
          showError(t.errGeneric);
          setBusy(false);
          return;
        }
        timedFetch(base + "/api/widget/" + encodeURIComponent(data.id) + "/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name,
            email: email,
            method: method,
            via: via || undefined,
            lang: data.locale,
            pageUrl: checkoutPageUrl(data.consultation),
            checkoutAttemptId: checkoutAttemptId,
            catalogId: free ? data.catalogId : undefined,
            consultationId: opts.credentials && opts.credentials.id,
            consultationToken: opts.credentials && opts.credentials.token,
            website: honeypot.value,
          }),
        }, free ? Math.max(1, Math.min(9000, freeDeadline - Date.now())) : CHECKOUT_TIMEOUT_MS)
          .then(function (res) {
            if (!currentSubmission()) return;
            if (res.status >= 500 && pos + 1 < bases.length) {
              sendCheckout(pos + 1);
              return null;
            }
            return res.json().catch(function () {
              return {};
            }).then(function (out) {
              if (!currentSubmission()) return;
              // A lost response may arrive on a different transport while mail is being sent.
              if (free && res.status === 202 && out && out.pending && Date.now() + 1500 < freeDeadline) {
                setTimeout(function () { sendCheckout(pos); }, 1500);
                return;
              }
              if (free && res.status === 200 && out && out.received === true) {
                if (out.successUrl && /^https?:\/\//i.test(out.successUrl)) window.location.href = out.successUrl;
                else render(host, data, Object.assign({}, opts, {
                  received: true, thanks: true, contact: { name: name, email: email },
                }));
                return;
              }
              if (!free && out && out.paymentUrl) {
                if (data.consultation && opts.credentials) saveConsultationReturn(data.id, opts.credentials);
                window.location.href = out.paymentUrl;
                return;
              }
              if (data.consultation && res.status === 409 && out && out.error === "unavailable") {
                render(host, data, Object.assign({}, opts, {
                  credentials: null, contact: null, resume: opts.credentials,
                }));
                return;
              }
              var key = (out && ERROR_TEXT[out.error]) || "errGeneric";
              if (out && out.error === "invalid_email") emailInput.classList.add("bad");
              if (out && out.error === "invalid_name" && nameInput) nameInput.classList.add("bad");
              showError(t[key] || t.errGeneric);
              setBusy(false);
            });
          })
          .catch(function () {
            if (!currentSubmission()) return;
            if (pos + 1 < bases.length) {
              sendCheckout(pos + 1);
              return;
            }
            showError(t.errGeneric);
            setBusy(false);
          });
      }
      sendCheckout(0);
    }

    if (!free && opts.unpaid) showError(t.errUnpaid || t.errGeneric);

    button.addEventListener("click", submit);
    [nameInput, emailInput].forEach(function (input) {
      if (!input) return;
      input.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") submit(ev);
      });
    });
    return dispose;
  }

  var CONSULT_COPY = {
    ru: {
      limit: "до {minutes} мин.",
      questionLabel: "Ваш вопрос",
      micUnavailable: "Запись недоступна в этом браузере.",
      remaining: "Осталось",
      discard: "Удалить запись",
      record: "Нажмите или удерживайте для записи",
      stop: "Остановить запись",
      again: "Записать заново",
      pending: "Разрешите доступ к микрофону",
      micError: "Не удалось записать звук. Проверьте доступ к микрофону.",
      sizeError: "Запись слишком длинная. Запишите более короткий вопрос.",
      saveError: "Не удалось сохранить вопрос. Попробуйте ещё раз.",
      resumeError: "Не удалось открыть сохранённый вопрос.",
      retry: "Повторить",
      startNew: "Задать новый вопрос",
      saving: "Сохраняем вопрос…",
    },
    en: {
      limit: "Up to {minutes} min",
      questionLabel: "Your question",
      micUnavailable: "Recording is unavailable in this browser.",
      remaining: "Remaining",
      discard: "Discard recording",
      record: "Tap or hold to record",
      stop: "Stop recording",
      again: "Record again",
      pending: "Allow microphone access",
      micError: "Could not record audio. Check microphone access.",
      sizeError: "Recording too long. Please record a shorter message.",
      saveError: "Could not save your question. Please try again.",
      resumeError: "Could not open your saved question.",
      retry: "Retry",
      startNew: "Ask a new question",
      saving: "Saving your question…",
    },
    de: {
      limit: "Bis {minutes} Min.",
      questionLabel: "Ihre Frage",
      micUnavailable: "Aufnahmen sind in diesem Browser nicht verfügbar.",
      remaining: "Verbleibend",
      discard: "Aufnahme löschen",
      record: "Zum Aufnehmen tippen oder gedrückt halten",
      stop: "Aufnahme stoppen",
      again: "Erneut aufnehmen",
      pending: "Mikrofonzugriff erlauben",
      micError: "Aufnahme fehlgeschlagen. Prüfen Sie den Mikrofonzugriff.",
      sizeError: "Die Aufnahme ist zu lang. Bitte nehmen Sie eine kürzere Nachricht auf.",
      saveError: "Ihre Frage konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.",
      resumeError: "Ihre gespeicherte Frage konnte nicht geöffnet werden.",
      retry: "Erneut versuchen",
      startNew: "Neue Frage stellen",
      saving: "Ihre Frage wird gespeichert…",
    },
    fr: {
      limit: "Jusqu’à {minutes} min",
      questionLabel: "Votre question",
      micUnavailable: "L’enregistrement est indisponible dans ce navigateur.",
      remaining: "Temps restant",
      discard: "Effacer l’enregistrement",
      record: "Appuyez brièvement ou maintenez pour enregistrer",
      stop: "Arrêter l’enregistrement",
      again: "Réenregistrer",
      pending: "Autorisez l’accès au microphone",
      micError: "Enregistrement impossible. Vérifiez l’accès au microphone.",
      sizeError: "L’enregistrement est trop long. Enregistrez un message plus court.",
      saveError: "Impossible d’enregistrer votre question. Veuillez réessayer.",
      resumeError: "Impossible d’ouvrir votre question enregistrée.",
      retry: "Réessayer",
      startNew: "Poser une nouvelle question",
      saving: "Enregistrement de votre question…",
    },
    it: {
      limit: "Fino a {minutes} min",
      questionLabel: "La tua domanda",
      micUnavailable: "La registrazione non è disponibile in questo browser.",
      remaining: "Tempo rimasto",
      discard: "Elimina registrazione",
      record: "Tocca o tieni premuto per registrare",
      stop: "Ferma la registrazione",
      again: "Registra di nuovo",
      pending: "Consenti l’accesso al microfono",
      micError: "Registrazione non riuscita. Controlla l’accesso al microfono.",
      sizeError: "La registrazione è troppo lunga. Registra un messaggio più breve.",
      saveError: "Impossibile salvare la domanda. Riprova.",
      resumeError: "Impossibile aprire la domanda salvata.",
      retry: "Riprova",
      startNew: "Fai una nuova domanda",
      saving: "Salvataggio della domanda…",
    },
    es: {
      limit: "Hasta {minutes} min",
      questionLabel: "Tu pregunta",
      micUnavailable: "La grabación no está disponible en este navegador.",
      remaining: "Queda",
      discard: "Eliminar grabación",
      record: "Toca o mantén pulsado para grabar",
      stop: "Detener la grabación",
      again: "Volver a grabar",
      pending: "Permite el acceso al micrófono",
      micError: "No se pudo grabar. Comprueba el acceso al micrófono.",
      sizeError: "La grabación es demasiado larga. Graba un mensaje más corto.",
      saveError: "No se pudo guardar tu pregunta. Inténtalo de nuevo.",
      resumeError: "No se pudo abrir la pregunta guardada.",
      retry: "Reintentar",
      startNew: "Hacer otra pregunta",
      saving: "Guardando tu pregunta…",
    },
    pt: {
      limit: "Até {minutes} min",
      questionLabel: "A sua pergunta",
      micUnavailable: "A gravação não está disponível neste navegador.",
      remaining: "Tempo restante",
      discard: "Eliminar gravação",
      record: "Toque ou mantenha premido para gravar",
      stop: "Parar gravação",
      again: "Gravar novamente",
      pending: "Permita o acesso ao microfone",
      micError: "Não foi possível gravar. Verifique o acesso ao microfone.",
      sizeError: "A gravação é demasiado longa. Grave uma mensagem mais curta.",
      saveError: "Não foi possível guardar a sua pergunta. Tente novamente.",
      resumeError: "Não foi possível abrir a pergunta guardada.",
      retry: "Tentar novamente",
      startNew: "Fazer uma nova pergunta",
      saving: "A guardar a sua pergunta…",
    },
    nl: {
      limit: "Tot {minutes} min",
      questionLabel: "Uw vraag",
      micUnavailable: "Opnemen is niet beschikbaar in deze browser.",
      remaining: "Resterend",
      discard: "Opname verwijderen",
      record: "Tik of houd ingedrukt om op te nemen",
      stop: "Opname stoppen",
      again: "Opnieuw opnemen",
      pending: "Geef toegang tot de microfoon",
      micError: "Opnemen is mislukt. Controleer de toegang tot de microfoon.",
      sizeError: "De opname is te lang. Neem een korter bericht op.",
      saveError: "Uw vraag kon niet worden opgeslagen. Probeer het opnieuw.",
      resumeError: "Uw opgeslagen vraag kon niet worden geopend.",
      retry: "Opnieuw proberen",
      startNew: "Een nieuwe vraag stellen",
      saving: "Uw vraag wordt opgeslagen…",
    },
  };

  function createRecorder(host, opts) {
    var labels = CONSULT_COPY[opts.locale] || CONSULT_COPY.ru;
    var limit = opts.role === "admin" ? 1800 : 900;
    var maxBytes = (opts.role === "admin" ? 32 : 16) * 1024 * 1024;
    var root = host.shadowRoot || host.attachShadow({ mode: "open" });
    var button = el("button", { type: "button", className: "mic", disabled: opts.preview });
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/></svg>';
    var hint = el("span", { className: "hint" });
    function label(value) {
      button.setAttribute("aria-label", value);
      button.title = value;
      hint.textContent = value;
    }
    label(labels.record);
    var reviewRoot = opts.reviewHost && (opts.reviewHost.shadowRoot || opts.reviewHost.attachShadow({ mode: "open" }));
    var discard = el("button", { type: "button", className: "discard", hidden: !reviewRoot, text: labels.discard });
    var timer = el("span", { className: "timer", role: "timer" });
    var inlineStatus = !opts.notice && el("div", { className: "mic-notice", role: "status" });
    var status = opts.notice || inlineStatus;
    var audio = el("audio", { controls: true, hidden: !reviewRoot });
    var durationLabel = reviewRoot && el("span", { className: "hint" });
    var wrap = el("div", { className: "rec", lang: opts.locale },
      reviewRoot ? [button, hint, timer, inlineStatus] : [button, hint, timer, audio, discard, inlineStatus]);
    var recorderCss =
      ":host{display:block}.rec{display:grid;position:relative;justify-items:center;gap:.45em;padding:.6em 0;min-width:0;text-align:center}" +
      "button{font:inherit;color:inherit;border:1px solid currentColor;border-radius:2em;padding:.55em .9em;background:transparent;" +
      "touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer}audio{display:block;width:100%;max-width:100%}" +
      "span{font-variant-numeric:tabular-nums}.mic{background:var(--hz-accent,#0f3d2e);color:var(--hz-on-accent,white);" +
      "width:3.3em;height:3.3em;display:grid;place-items:center;border:0;border-radius:50%;padding:0;" +
      "transition:box-shadow .12s}.hint,.timer{font-size:var(--hz-recorder-caption-size,.82em);line-height:1.25}" +
      ".timer.ending{font-weight:700}[hidden],.mic-notice:empty{display:none}" +
      ".discard{word-spacing:-.18em;letter-spacing:normal}.review{box-sizing:border-box;align-content:center;height:100%}" +
      ".mic-notice{position:absolute;bottom:.5em;max-width:100%;padding:.55em .75em;border-radius:.6em;background:#1f2937;color:#fff;" +
      "font:inherit;font-size:.85em;line-height:1.35;pointer-events:none;overflow-wrap:anywhere}";
    var style = el("style", { text: recorderCss });
    root.appendChild(style);
    root.appendChild(wrap);
    var review, reviewStyle;
    if (reviewRoot) {
      review = el("div", { className: "rec review", lang: opts.locale }, [audio, durationLabel, discard]);
      reviewStyle = el("style", { text: recorderCss });
      reviewRoot.appendChild(reviewStyle);
      reviewRoot.appendChild(review);
    }
    var session = null;
    var previewUrl = null;
    var destroyed = false;
    var pointer = null;
    var hasMicrophoneAccess = false;
    var noticeTimer;
    var idleLimit = labels.limit.replace("{minutes}", String(limit / 60));

    function notice(message, timeout) {
      clearTimeout(noticeTimer);
      status.textContent = message;
      if (message && timeout) noticeTimer = setTimeout(function () { status.textContent = ""; }, timeout);
    }

    function displayTime(seconds) {
      return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    }
    timer.textContent = idleLimit;
    if (durationLabel) durationLabel.textContent = displayTime(0);
    function release(s) {
      clearTimeout(s.permissionHint);
      clearInterval(s.tick);
      clearTimeout(s.deadline);
      if (s.stream) s.stream.getTracks().forEach(function (track) { track.stop(); });
      if (s.context) s.context.close().catch(function () {});
      button.style.boxShadow = "";
    }
    function clearPreview() {
      if (!previewUrl) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      if (!reviewRoot) {
        audio.hidden = true;
        discard.hidden = true;
      }
    }
    function reset(s, message) {
      if (session !== s) return;
      session = null;
      if (s.recorder && s.recorder.state !== "inactive") s.recorder.stop();
      release(s);
      label(previewUrl ? labels.again : labels.record);
      if (opts.onBusyChange) opts.onBusyChange(false);
      timer.textContent = idleLimit;
      timer.className = "timer";
      notice(message || "", 6000);
    }
    function stop() {
      var s = session;
      if (!s || s.stopping) return;
      if (!s.recorder) { reset(s); return; } // Released while permission was pending.
      s.stopping = true;
      s.duration = (performance.now() - s.start) / 1000;
      if (s.recorder.state !== "inactive") s.recorder.stop();
    }
    async function start() {
      if (destroyed || session || opts.preview) return;
      var Recorder = window.MediaRecorder;
      var devices = navigator.mediaDevices;
      if (!Recorder || !devices || typeof devices.getUserMedia !== "function") {
        notice(labels.micUnavailable, 6000);
        return;
      }
      var s = {};
      session = s;
      if (opts.onBusyChange) opts.onBusyChange(true);
      notice("");
      try {
        // Request in the button gesture. The delayed hint must not delay recording.
        var request = devices.getUserMedia({ audio: { channelCount: { ideal: 1 } } });
        if (!hasMicrophoneAccess) {
          s.permissionHint = setTimeout(function () {
            if (session === s && !s.stream) notice(labels.pending);
          }, 450);
          // Optional: some browsers already know the site's permission on a new visit.
          if (navigator.permissions && typeof navigator.permissions.query === "function") {
            try {
              navigator.permissions.query({ name: "microphone" }).then(function (permission) {
                if (permission.state === "granted" && session === s && !s.stream) {
                  clearTimeout(s.permissionHint);
                  notice("");
                }
              }).catch(function () {});
            } catch (_) { /* Recording still works without the Permissions API. */ }
          }
        }
        var stream = await request;
        if (session !== s) { stream.getTracks().forEach(function (track) { track.stop(); }); return; }
        s.stream = stream;
        hasMicrophoneAccess = true;
        clearTimeout(s.permissionHint);
        notice("");
        var mime = typeof Recorder.isTypeSupported === "function" &&
          ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(function (type) {
            return Recorder.isTypeSupported(type);
          });
        var rec;
        try {
          rec = new Recorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
        } catch (e) {
          if (!mime) throw e;
          rec = new Recorder(stream, { mimeType: mime });
        }
        s.recorder = rec;
        var chunks = [];
        rec.ondataavailable = function (ev) { if (ev.data.size) chunks.push(ev.data); };
        rec.onerror = function () { reset(s, labels.micError); };
        rec.onstop = function () {
          if (session !== s) return;
          var duration = s.duration || (performance.now() - s.start) / 1000;
          var contentType = (rec.mimeType || (chunks[0] && chunks[0].type) || mime || "").split(";")[0].toLowerCase().trim();
          var blob = new Blob(chunks, { type: contentType });
          reset(s);
          if (!blob.size || duration <= 0 || !/^audio\/(webm|mp4|ogg)$/.test(contentType)) {
            notice(labels.micError, 6000);
            return;
          }
          if (blob.size > maxBytes || duration > limit + 1) { notice(labels.sizeError, 6000); return; }
          previewUrl = URL.createObjectURL(blob);
          audio.src = previewUrl;
          audio.hidden = false;
          discard.hidden = false;
          label(labels.again);
          timer.textContent = displayTime(Math.ceil(Math.min(limit, duration)));
          if (durationLabel) durationLabel.textContent = timer.textContent;
          opts.onChange({ blob: blob, bytes: blob.size, contentType: contentType, duration: Math.min(limit, duration) });
          if (reviewRoot) discard.focus?.({ preventScroll: true });
        };
        s.start = performance.now();
        rec.start(1000);
        clearPreview();
        opts.onChange(null);
        label(labels.stop);
        timer.textContent = displayTime(0);
        stream.getTracks().forEach(function (track) {
          if (track.addEventListener) track.addEventListener("ended", function () { if (session === s) stop(); }, { once: true });
        });
        s.deadline = setTimeout(stop, limit * 1000);
        var analyser, samples;
        try {
          var Context = window.AudioContext || window.webkitAudioContext;
          s.context = new Context();
          analyser = s.context.createAnalyser();
          analyser.fftSize = 256;
          s.context.createMediaStreamSource(stream).connect(analyser);
          samples = new Uint8Array(analyser.fftSize);
          s.context.resume().catch(function () {});
        } catch (e) { /* recording remains usable without a volume meter */ }
        s.tick = setInterval(function () {
          var left = Math.max(0, Math.ceil(limit - (performance.now() - s.start) / 1000));
          timer.className = left <= 60 ? "timer ending" : "timer";
          timer.textContent = left <= 60
            ? labels.remaining + " " + displayTime(left)
            : displayTime(limit - left);
          if (!left) { stop(); return; }
          if (samples) {
            analyser.getByteTimeDomainData(samples);
            var peak = 0;
            for (var i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i] - 128));
            button.style.boxShadow = "0 0 0 " + (2 + Math.min(12, peak / 4)) + "px rgba(70,150,108,.3)";
          }
        }, 120);
      } catch (e) {
        if (e && e.name === "NotAllowedError") hasMicrophoneAccess = false;
        reset(s, labels.micError);
      }
    }

    button.addEventListener("pointerdown", function (ev) {
      if (!ev.isPrimary || ev.button !== 0 || destroyed) return;
      pointer = { id: ev.pointerId, started: !session };
      try { if (button.setPointerCapture) button.setPointerCapture(ev.pointerId); }
      catch (_) { /* A system permission prompt can release the pointer. */ }
      if (session) stop(); else start();
    });
    button.addEventListener("pointerup", function (ev) {
      if (!pointer || ev.pointerId !== pointer.id) return;
      // Permission prompts can outlive a hold. Once granted, the first recording
      // continues in tap mode until the visitor explicitly stops it.
      if (pointer.started && session && session.recorder && performance.now() - session.start >= 350) stop();
      pointer = null;
    });
    button.addEventListener("pointercancel", function () {
      pointer = null;
      if (session && session.recorder && performance.now() - session.start >= 350) stop();
    });
    discard.addEventListener("click", function () {
      if (session) return;
      clearPreview();
      label(labels.record);
      timer.textContent = idleLimit;
      opts.onChange(null);
      if (reviewRoot) button.focus?.({ preventScroll: true });
    });
    button.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    button.addEventListener("click", function (ev) {
      if (ev.detail === 0 || !window.PointerEvent) { if (session) stop(); else start(); }
    });
    function leave() { if (session) reset(session); }
    function onVisibilityChange() {
      if (document.hidden && session && session.recorder) stop();
    }
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return { destroy: function () {
      if (destroyed) return;
      destroyed = true;
      leave();
      clearPreview();
      notice("");
      window.removeEventListener("pagehide", leave);
      if (document.removeEventListener) document.removeEventListener("visibilitychange", onVisibilityChange);
      root.removeChild(wrap);
      root.removeChild(style);
      if (reviewRoot) {
        reviewRoot.removeChild(review);
        reviewRoot.removeChild(reviewStyle);
      }
    } };
  }

  function consumeConsultationLink() {
    var url = new URL(window.location.href);
    if (!url.hash.startsWith("#hz-consult=")) return null;
    var match = /^#hz-consult=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([0-9a-f]+)$/i.exec(url.hash);
    url.hash = "";
    try { window.history.replaceState(window.history.state, "", url.href); } catch (e) {}
    return match ? { id: match[1], token: match[2] } : null;
  }

  function saveConsultationReturn(widgetId, credentials) {
    try {
      var key = "hz-consultation:" + widgetId;
      if (credentials) window.sessionStorage.setItem(key, JSON.stringify({
        id: credentials.id, token: credentials.token, until: Date.now() + 7 * 86400000,
      }));
      else window.sessionStorage.removeItem(key);
    } catch (e) { /* Denied storage still allows recovery by email. */ }
  }

  function readConsultationReturn(widgetId) {
    try {
      var value = JSON.parse(window.sessionStorage.getItem("hz-consultation:" + widgetId) || "null");
      if (value && value.until > Date.now() && /^[0-9a-f-]{36}$/i.test(value.id)
        && /^[0-9a-f]{64}$/.test(value.token)) return { id: value.id, token: value.token };
    } catch (e) { /* Denied or corrupt storage. */ }
    saveConsultationReturn(widgetId, null);
    return null;
  }

  function checkoutPageUrl(consultation) {
    var url = new URL(window.location.href);
    if (consultation) return url.origin + url.pathname;
    if (url.hash.startsWith("#hz-consult=")) url.hash = "";
    return url.href;
  }

  async function consultationPost(bases, action, body) {
    for (var i = 0; i < bases.length; i++) {
      var response;
      try {
        response = await timedFetch(bases[i] + "/api/consultations/" + action, {
          method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        }, CHECKOUT_TIMEOUT_MS);
        if (response.ok) return await response.json();
      } catch (error) {
        if (i + 1 === bases.length) throw error;
        continue;
      }
      if (response.status < 500 || i + 1 === bases.length) {
        var failure = new Error();
        failure.status = response.status;
        throw failure;
      }
    }
    throw new Error();
  }

  // Supabase's signed PUT ticket also authorizes TUS for the same object.
  var AUDIO_CHUNK_BYTES = 6 * 1024 * 1024;
  var AUDIO_UPLOAD_TIMEOUT_MS = 300000;

  async function uploadQuestionAudio(signedUrl, recording, upload, isCurrent) {
    var target = new URL(signedUrl);
    if (target.protocol !== "https:") throw new Error();
    var object = target.pathname.match(/^\/storage\/v1\/object\/upload\/sign\/consultation-audio\/([a-f0-9-]+\/question\.(?:m4a|webm|ogg))$/i);
    var signature = target.searchParams.get("token");
    var project = target.hostname.match(/^([a-z0-9]+)\.supabase\.co$/);
    if (recording.bytes > AUDIO_CHUNK_BYTES && object && signature && project) {
      var endpoint = new URL("https://" + project[1] + ".storage.supabase.co/storage/v1/upload/resumable/sign");
      var headers = { "Tus-Resumable": "1.0.0", "x-signature": signature };
      function tusRequest(url, method, extra, body, timeout) {
        return timedFetch(url, {
          method: method, headers: Object.assign({}, headers, extra), body: body,
          cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        }, timeout);
      }
      function readOffset(response) {
        var value = response.headers.get("Upload-Offset");
        var offset = Number(value);
        if (!response.ok || !/^\d+$/.test(value || "") || offset > recording.bytes) throw new Error();
        return offset;
      }

      var offset = 0;
      if (upload.url) {
        var head = await tusRequest(upload.url, "HEAD", {}, undefined, CONFIG_TIMEOUT_MS);
        if (head.status === 404 || head.status === 410) upload.url = null;
        else offset = readOffset(head);
      }
      if (!upload.url && isCurrent()) {
        var metadata = [
          "bucketName " + btoa("consultation-audio"),
          "objectName " + btoa(object[1]),
          "contentType " + btoa(recording.contentType),
        ].join(",");
        var created = await tusRequest(endpoint.href, "POST", {
          "Upload-Length": String(recording.bytes), "Upload-Metadata": metadata,
        }, undefined, CONFIG_TIMEOUT_MS).catch(function () { return null; });
        var location = created && created.ok && created.headers.get("Location");
        if (location) {
          var sessionUrl = new URL(location, endpoint);
          if (sessionUrl.origin !== endpoint.origin || !sessionUrl.pathname.startsWith(endpoint.pathname + "/")) throw new Error();
          upload.url = sessionUrl.href;
        }
      }
      if (upload.url) {
        while (offset < recording.bytes && isCurrent()) {
          var end = Math.min(offset + AUDIO_CHUNK_BYTES, recording.bytes);
          var part = await tusRequest(upload.url, "PATCH", {
            "Content-Type": "application/offset+octet-stream", "Upload-Offset": String(offset),
          }, recording.blob.slice(offset, end), AUDIO_UPLOAD_TIMEOUT_MS);
          // Keep the session on failure. The next click uses HEAD to recover its offset.
          if (readOffset(part) !== end) throw new Error();
          offset = end;
        }
        return offset === recording.bytes;
      }
    }

    if (!isCurrent()) return false;
    var put = await timedFetch(target.href, {
      method: "PUT", headers: { "Content-Type": recording.contentType },
      body: recording.blob, referrerPolicy: "no-referrer", credentials: "omit",
    }, AUDIO_UPLOAD_TIMEOUT_MS);
    return put.ok;
  }

  function consultationStep(card, data, opts, bases, isCurrent, checkout) {
    var copy = CONSULT_COPY[data.locale] || CONSULT_COPY.ru;
    var recordingBusy = false;
    var uploaded = false;
    var upload = {};
    var recording = null;
    var recorder = null;
    var busy = false;
    var lastPayload = null;
    var requestId = null;
    var text = el("textarea", { className: "field", rows: 5, maxlength: 12000, "aria-label": copy.questionLabel });
    var audioHost = el("div", { className: "mic-host" });
    var micNotice = el("div", { className: "mic-notice", role: "status" });
    var reviewHost = el("div");
    var input = el("div", { className: "question-input" }, [text, audioHost]);
    var content = el("div", { className: "question-content" }, [input, reviewHost, micNotice]);
    var next = el("button", { type: "button", className: "pay" });
    var status = el("div", { className: "question-status", role: "status" });
    var question = el("fieldset", { className: "question", "aria-label": copy.questionLabel });
    var texts = data.texts;
    var title = String(texts.questionPrompt || "").trim();
    var description = String(texts.questionNotice || "").trim();
    var footer = String(texts.questionFooter || "").trim();
    var parts = {
      questionPrompt: title && el("h2", { className: "title", text: title }),
      questionNotice: description && multiline(description, "text"),
      questionInput: content,
      questionContinue: next,
      questionFooter: footer && multiline(footer, "footer"),
    };
    var elements = data.questionElements || Object.keys(parts).map(function (type) { return { type: type, visible: true }; });
    elements.forEach(function (item) {
      if (!item.visible || !Object.prototype.hasOwnProperty.call(parts, item.type) || !parts[item.type]) return;
      if (item.type === "questionContinue") question.appendChild(status);
      question.appendChild(parts[item.type]);
    });
    function setPanel(panel, className, visible) {
      panel.className = className + (visible ? "" : " question-inactive");
      panel.setAttribute("aria-hidden", String(!visible));
      panel.inert = !visible || busy;
    }
    function refresh() {
      var written = text.value.trim();
      text.disabled = busy || recordingBusy;
      setPanel(input, "question-input", !recording);
      setPanel(reviewHost, "question-review", !!recording);
      next.textContent = busy ? copy.saving : texts.questionContinue;
      next.disabled = busy || recordingBusy || (!opts.preview && !written && !recording);
      next.className = busy ? "pay busy" : "pay";
      question.disabled = busy;
    }
    text.addEventListener("input", refresh);

    next.addEventListener("click", async function () {
      var payload = recording || text.value.trim();
      if (opts.preview || busy || recordingBusy || !isCurrent() || !payload) return;
      busy = true;
      status.textContent = "";
      refresh();
      try {
        if (lastPayload !== payload) {
          requestId = newRequestId();
          uploaded = false;
          upload = {};
          lastPayload = payload;
        }
        var body = { widgetId: data.id, requestId: requestId };
        if (!recording) body.text = payload;
        else Object.assign(body, { bytes: payload.bytes, duration: payload.duration, contentType: payload.contentType });
        var draft = await consultationPost(bases, "draft", body);
        if (!isCurrent()) return;
        if (typeof draft.id !== "string" || !draft.id || typeof draft.token !== "string" || !draft.token) throw new Error();
        var credentials = { id: draft.id, token: draft.token };
        if (recording) {
          // A lost upload response can leave the file already present.
          // Confirmation checks the finished object before payment.
          if (!uploaded && draft.ready !== true) {
            uploaded = await uploadQuestionAudio(draft.uploadUrl, payload, upload, isCurrent).catch(function () { return false; });
          }
          if (!isCurrent()) return;
          try { await consultationPost(bases, "confirm", credentials); }
          catch (err) { if (err.status === 409) uploaded = false; throw err; }
        }
        if (isCurrent()) checkout(credentials, {});
      } catch (e) {
        if (isCurrent()) { busy = false; status.textContent = copy.saveError; refresh(); }
      }
    });

    function showQuestion() {
      card.replaceChildren(question);
      if (!recorder) recorder = createRecorder(audioHost, {
        role: "user", locale: data.locale, preview: opts.preview, reviewHost: reviewHost, notice: micNotice,
        onChange: function (value) { recording = value; refresh(); },
        onBusyChange: function (on) { recordingBusy = on; refresh(); },
      });
      refresh();
    }
    if (opts.resume && !opts.preview) {
      var retry = el("button", { type: "button", text: copy.retry });
      var fresh = el("button", { type: "button", text: copy.startNew });
      async function validate() {
        card.replaceChildren(el("div", { role: "status", text: "…" }));
        try {
          var contact = await consultationPost(bases, "resume", Object.assign({ widgetId: data.id }, opts.resume));
          if (typeof contact.email !== "string" || typeof contact.name !== "string") throw new Error();
          if (isCurrent()) checkout(opts.resume, contact);
        } catch (e) {
          if (!isCurrent()) return;
          if (e.status === 404 || e.status === 410 || e.status === 409) {
            saveConsultationReturn(data.id, null);
            showQuestion();
            status.textContent = copy.resumeError;
          } else card.replaceChildren(el("div", { role: "status", text: copy.resumeError }), retry, fresh);
        }
      }
      retry.addEventListener("click", validate);
      fresh.addEventListener("click", function () {
        saveConsultationReturn(data.id, null);
        showQuestion();
      });
      validate();
    } else showQuestion();
    return function () {
      text.value = "";
      if (recorder) recorder.destroy();
      lastPayload = recording = null;
    };
  }

  function normalizeBase(value) {
    return String(value || "").trim().replace(/\/+$/, "");
  }

  /**
   * API bases to try, in order: data-api → script origin (legacy embeds) → fallbacks.
   * A base is an origin, optionally with a path prefix (e.g. https://site/hz).
   */
  function resolveApiBases(script) {
    var bases = [];
    function add(base) {
      if (!base) return;
      if (bases.indexOf(base) < 0) bases.push(base);
    }
    var declared = normalizeBase(script.getAttribute("data-api"));
    if (declared) {
      try {
        add(new URL(declared, window.location.href).toString().replace(/\/+$/, ""));
      } catch (e) {
        add(declared);
      }
    } else {
      try {
        add(new URL(script.src, window.location.href).origin);
      } catch (e) {
        /* no usable origin; fallbacks still apply */
      }
    }
    FALLBACK_API_BASES.forEach(add);
    return bases;
  }

  /** fetch with a per-attempt timeout; plain fetch when AbortController is missing. */
  function timedFetch(url, init, timeoutMs) {
    if (typeof AbortController !== "function") return fetch(url, init);
    var controller = new AbortController();
    var timer = setTimeout(function () {
      try {
        controller.abort();
      } catch (e) {
        /* ignore */
      }
    }, timeoutMs);
    var merged = { method: "GET" };
    if (init) {
      for (var k in init) {
        if (!Object.prototype.hasOwnProperty.call(init, k)) continue;
        merged[k] = init[k];
      }
    }
    merged.signal = controller.signal;
    return fetch(url, merged).then(
      function (res) {
        clearTimeout(timer);
        return res;
      },
      function (err) {
        clearTimeout(timer);
        throw err;
      },
    );
  }

  /**
   * Race only idempotent config GETs: give the primary a head start, then
   * overlap the fallback paths rather than wait 8 s for each. The timeout
   * covers the entire JSON body, including a stalled body after headers.
   * Checkout POSTs retain their existing sequential behavior.
   */
  function loadWidgetConfig(bases, id, lang, expectsQuestion, done) {
    var index = 0;
    var pending = 0;
    var finished = false;
    var hedgeTimer = null;
    var cancellers = [];
    function finish(data, base) {
      if (finished) return;
      finished = true;
      if (hedgeTimer !== null) clearTimeout(hedgeTimer);
      cancellers.forEach(function (cancel) { cancel(); });
      done(data, base);
    }
    function attempt() {
      if (finished) return;
      if (hedgeTimer !== null) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      if (index >= bases.length) {
        if (!pending) finish(null, null);
        return;
      }
      var base = bases[index++];
      pending += 1;
      var url =
        base + "/api/widget/" + encodeURIComponent(id) +
        "?lang=" + encodeURIComponent(lang) + "&tz=" + encodeURIComponent(timeZone()) + "&v=" + WIDGET_SCRIPT_VERSION;
      var controller = typeof AbortController === "function" ? new AbortController() : null;
      var settled = false;
      var timer = setTimeout(function () {
        complete(null);
        if (controller) controller.abort();
      }, CONFIG_TIMEOUT_MS);
      cancellers.push(function () {
        clearTimeout(timer);
        if (!settled && controller) controller.abort();
      });
      function complete(data) {
        if (settled || finished) return;
        settled = true;
        clearTimeout(timer);
        pending -= 1;
        if (data && data.id === id && data.texts && (!expectsQuestion || data.consultation === true)) {
          finish(data, base);
        } else if (index < bases.length) {
          attempt();
        } else if (!pending) {
          finish(null, null);
        }
      }
      if (index < bases.length) hedgeTimer = setTimeout(attempt, CONFIG_HEDGE_MS);
      fetch(url, controller ? { cache: "no-store", signal: controller.signal } : { cache: "no-store" })
        .then(function (res) {
          return res.ok ? res.json() : null;
        })
        .then(complete)
        .catch(function () { complete(null); });
    }
    attempt();
  }

  function mount(script) {
    var expectsQuestion = script.getAttribute("data-flow") === "consultation";
    if (script.getAttribute("data-hz-mounted")) {
      if (Number(script.getAttribute("data-hz-version")) >= WIDGET_SCRIPT_VERSION) return;
      var oldHost = script.nextElementSibling;
      if (oldHost && oldHost.classList.contains("harmonizer-widget")) {
        if (oldHost.__hzDispose) oldHost.__hzDispose();
        oldHost.remove();
      }
    }
    script.setAttribute("data-hz-mounted", "1");
    script.setAttribute("data-hz-version", String(WIDGET_SCRIPT_VERSION));
    var id = (script.getAttribute("data-id") || "").trim();
    if (!id) return;
    var bases = resolveApiBases(script);
    if (!bases.length) return;
    var host = document.createElement("div");
    host.className = "harmonizer-widget";
    script.parentNode.insertBefore(host, script.nextSibling);

    var lang = pickLocale(script.getAttribute("data-lang"));

    function showLoadFail() {
      var root = host.shadowRoot || host.attachShadow({ mode: "open" });
      while (root.firstChild) root.removeChild(root.firstChild);
      root.appendChild(el("style", { text: LOAD_FAIL_CSS }));
      root.appendChild(el("div", { className: "hz-loadfail", text: LOAD_FAIL_TEXTS[lang] || LOAD_FAIL_TEXTS.ru }));
    }

    function start() {
      loadWidgetConfig(bases, id, lang, expectsQuestion, function (data, base) {
        if (host.isConnected === false) return;
        if (!data) {
          // Every path is down right now: say so visibly and keep retrying in
          // the background — when a path recovers, the form appears by itself.
          showLoadFail();
          setTimeout(start, LOAD_RETRY_MS);
          return;
        }
        // The base that answered becomes the first choice for checkout.
        var ordered = [base].concat(bases.filter(function (b) {
          return b !== base;
        }));
        if (data.consultation && returnPaidId === id) saveConsultationReturn(id, null);
        render(host, data, {
          apiBases: ordered,
          resume: consultationLink || (data.consultation && returnUnpaidId === id ? readConsultationReturn(id) : null),
          thanks: returnPaidId === id,
          unpaid: returnUnpaidId === id,
        });
      });
    }

    start();
  }

  var consultationLink = consumeConsultationLink();

  function mountAll() {
    var scripts = document.querySelectorAll("script[data-id][src*='widget.js']");
    for (var i = 0; i < scripts.length; i++) window.HarmonizerWidget.mount(scripts[i]);
  }

  if (!window.HarmonizerWidget || !(window.HarmonizerWidget.version >= WIDGET_SCRIPT_VERSION)) {
    window.HarmonizerWidget = { version: WIDGET_SCRIPT_VERSION, render: render, createRecorder: createRecorder, mount: mount };
  }

  var current = document.currentScript;
  if (current && current.getAttribute("data-id")) window.HarmonizerWidget.mount(current);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAll);
  } else {
    mountAll();
  }
})();
