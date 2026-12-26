const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const languages = ["en", "om", "am"];

function loadDictionary(language) {
  const file = path.join(root, "public", "js", "translations", `${language}.js`);
  const source = fs.readFileSync(file, "utf8");
  const window = { HUL_TRANSLATIONS: {} };
  vm.runInNewContext(source, { window, Object });
  const keys = [...source.matchAll(/"([^"\r\n]+)"\s*:/g)].map((match) => match[1]);
  return { dictionary: window.HUL_TRANSLATIONS[language], keys };
}

test("translation dictionaries have identical, unique, non-empty keys", () => {
  const dictionaries = Object.fromEntries(languages.map((language) => [
    language,
    loadDictionary(language)
  ]));
  const englishKeys = Object.keys(dictionaries.en.dictionary).sort();

  for (const language of languages) {
    const { dictionary, keys } = dictionaries[language];
    assert.equal(new Set(keys).size, keys.length, `${language} has duplicate declarations`);
    assert.deepEqual(Object.keys(dictionary).sort(), englishKeys, `${language} key set differs from English`);
    for (const key of englishKeys) {
      assert.equal(typeof dictionary[key], "string", `${language}.${key} is not a string`);
      assert.ok(dictionary[key].trim(), `${language}.${key} is empty`);
    }
  }
});

test("literal frontend translation references exist in all dictionaries", () => {
  const app = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
  const usedKeys = new Set([
    ...[...app.matchAll(/\bt\(\s*["']([^"']+)["']/g)].map((match) => match[1]),
    ...[...html.matchAll(/data-i18n(?:-[\w-]+)?=["']([^"']+)["']/g)].map((match) => match[1])
  ]);

  for (const language of languages) {
    const { dictionary } = loadDictionary(language);
    for (const key of usedKeys) {
      assert.ok(dictionary[key], `${language} is missing referenced key ${key}`);
    }
  }
});

test("language controller keeps its public selection state current", () => {
  const saved = new Map([["hul-language", "en"]]);
  const codeElement = { textContent: "" };
  const document = {
    documentElement: {},
    querySelector: () => codeElement,
    dispatchEvent() {}
  };
  const window = {};
  const localStorage = {
    getItem: (key) => saved.get(key) || null,
    setItem: (key, value) => saved.set(key, value)
  };
  const CustomEvent = function CustomEvent(type, options) {
    this.type = type;
    this.detail = options.detail;
  };
  const source = fs.readFileSync(path.join(root, "public", "js", "language.js"), "utf8");

  vm.runInNewContext(source, { window, document, localStorage, CustomEvent });
  window.HULI18n.setLanguage("om");

  assert.equal(window.HULI18n.language, "om");
  assert.equal(document.documentElement.lang, "om");
  assert.equal(codeElement.textContent, "OM");
  assert.equal(saved.get("hul-language"), "om");
});
