(function () {
  const key = "hul-theme";
  let preference = localStorage.getItem(key) || "system";

  function resolve(mode) {
    if (mode === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return mode === "dark" ? "dark" : "light";
  }

  function apply(mode = preference) {
    preference = ["light","dark","system"].includes(mode) ? mode : "system";
    const resolved = resolve(preference);
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
    document.documentElement.style.colorScheme = resolved;
  }

  window.HULTheme = {
    preference,
    apply,
    set(mode) {
      if (!["light","dark","system"].includes(mode)) return;
      localStorage.setItem(key, mode);
      preference = mode;
      apply(mode);
      document.dispatchEvent(new CustomEvent("themechange", { detail: { preference: mode, resolved: resolve(mode) } }));
    },
    get() { return preference; }
  };

  apply();
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (preference === "system") apply("system");
  });
})();
