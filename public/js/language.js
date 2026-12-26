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
    language: current,
    t(key, vars) {
      const dictionaries = window.HUL_TRANSLATIONS || {};
      const english = dictionaries.en || {};
      const selected = dictionaries[current] || english;
      const message = selected[key] ?? english[key];
      return message ? format(message, vars) : key;
    },
    setLanguage(language, persist = true) {
      if (!supported.includes(language)) return;
      current = language;
      document.documentElement.lang = language;
      if (persist) localStorage.setItem(stateKey, language);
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
    }
  };
  document.documentElement.lang = current;
})();
