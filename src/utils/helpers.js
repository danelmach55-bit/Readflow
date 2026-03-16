function shuffleArray(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getTodayKey() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(today.getDate()).padStart(2, "0")}`;
}

function cleanSelectedWord(rawText) {
  if (!rawText) return "";

  return rawText
    .replace(/\u00A0/g, " ")
    .trim()
    .replace(/^[^A-Za-z]+/, "")
    .replace(/[^A-Za-z]+$/, "")
    .trim();
}

function normalizeWordForCompare(word) {
  return cleanSelectedWord(word).toLowerCase();
}

function isSingleValidWord(word) {
  const cleaned = cleanSelectedWord(word);
  if (!cleaned) return false;
  if (cleaned.includes(" ")) return false;
  return /^[A-Za-z]+$/.test(cleaned);
}

function sanitizeSavedWords(words) {
  const seen = new Map();

  (Array.isArray(words) ? words : []).forEach((item) => {
    if (!item || typeof item !== "object") return;

    const cleanedWord = cleanSelectedWord(item.word || "");
    const normalized = normalizeWordForCompare(cleanedWord);

    if (!normalized) return;

    if (!seen.has(normalized)) {
      seen.set(normalized, {
        word: cleanedWord,
        translation: item.translation || "לא נמצא תרגום",
        definition: item.definition || "No definition found",
      });
    }
  });

  return Array.from(seen.values());
}

export {
  shuffleArray,
  getTodayKey,
  cleanSelectedWord,
  normalizeWordForCompare,
  isSingleValidWord,
  sanitizeSavedWords,
};
