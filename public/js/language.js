(function () {
  const supported = ["en", "om", "am"];
  const stateKey = "hul-language";
  let current = localStorage.getItem(stateKey) || "en";
  if (!supported.includes(current)) current = "en";

  function format(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (_, key) =>
      vars && vars[key] !== undefined ? String(vars[key]) : ""
    );
  }

  window.HULI18n = {
    get language() {
      return current;
    },
    t(key, vars) {
      const dictionaries = window.HUL_TRANSLATIONS || {};
      const selected = dictionaries[current] || {};
      const message = selected[key];
      return message ? format(message, vars) : key;
    },
    setLanguage(language, persist = true) {
      if (!supported.includes(language)) return;
      current = language;
      document.documentElement.lang = language;
      if (persist) localStorage.setItem(stateKey, language);
      const code = document.querySelector("#language-code");
      if (code) code.textContent = language.toUpperCase();
      document.dispatchEvent(new CustomEvent("languagechange", { detail: { language } }));
    },
    coverage() {
      const dictionaries = window.HUL_TRANSLATIONS || {};
      const keys = Object.keys(dictionaries.en || {});
      return Object.fromEntries(supported.map((language) => [
        language,
        {
          total: keys.length,
          translated: keys.filter((key) => Boolean(dictionaries[language]?.[key])).length,
          missing: keys.filter((key) => !dictionaries[language]?.[key])
        }
      ]));
    },
    auditHardcoded() {
      if (typeof document === "undefined") return [];
      const visible = [...document.querySelectorAll("body *")]
        .filter((element) => {
          if (element.closest("script,style")) return false;
          if (element.children.length) return false;
          return Boolean(element.textContent?.trim());
        })
        .map((element) => element.textContent.trim())
        .filter((text, index, array) => array.indexOf(text) === index);
      return visible;
    }
  };
  document.documentElement.lang = current;
})();
