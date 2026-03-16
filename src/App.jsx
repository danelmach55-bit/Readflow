import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import localforage from "localforage";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./App.css";
import {
  shuffleArray,
  getTodayKey,
  cleanSelectedWord,
  normalizeWordForCompare,
  isSingleValidWord,
  sanitizeSavedWords,
} from "./utils/helpers.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STORAGE_KEYS = {
  booksMeta: "readflow_books_meta",
  savedWords: "readflow_saved_words",
  readingProgress: "readflow_reading_progress",
  themeMode: "readflow_theme_mode",
  dailyGoal: "readflow_daily_goal",
  dailyProgress: "readflow_daily_progress",
};

const DEFAULT_BOOKS = [
  { id: "builtin_ronaldo-bio", name: "Ronaldo Bio", createdAt: 0, filePath: "/books/ronaldo-bio.pdf", isBuiltIn: true },
  { id: "builtin_football-stories", name: "Football Stories", createdAt: 0, filePath: "/books/football-stories.pdf", isBuiltIn: true },
  { id: "builtin_the-alchemist", name: "The Alchemist", createdAt: 0, filePath: "/books/the-alchemist.pdf", isBuiltIn: true },
  { id: "builtin_the-little-prince", name: "The Little Prince", createdAt: 0, filePath: "/books/the-little-prince.pdf", isBuiltIn: true },
  { id: "builtin_zero-to-one", name: "Zero to One", createdAt: 0, filePath: "/books/zero-to-one.pdf", isBuiltIn: true },
];

function App() {
  const [screen, setScreen] = useState("home");
  const [books, setBooks] = useState([]);
  const [selectedBook, setSelectedBook] = useState(null);
  const [savedWords, setSavedWords] = useState([]);
  const [pdfFile, setPdfFile] = useState(null);
  const [numPages, setNumPages] = useState(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [selectedWordData, setSelectedWordData] = useState(null);
  const [readingProgress, setReadingProgress] = useState({});
  const [isLoading, setIsLoading] = useState(true);

  const [pageScale, setPageScale] = useState(1);
  const [pageFlipDirection, setPageFlipDirection] = useState("forward");
  const [pageFlipKey, setPageFlipKey] = useState(0);
  const [saveButtonState, setSaveButtonState] = useState("idle");
  const [readerPageWidth, setReaderPageWidth] = useState(620);
  const [highlightSavedWords, setHighlightSavedWords] = useState(true);

  const [quizWords, setQuizWords] = useState([]);
  const [quizCurrentIndex, setQuizCurrentIndex] = useState(0);
  const [quizAnswer, setQuizAnswer] = useState("");
  const [quizFeedback, setQuizFeedback] = useState(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [quizSelectedOption, setQuizSelectedOption] = useState(null);

  const [themeMode, setThemeMode] = useState("light");
  const [dailyGoal, setDailyGoal] = useState(10);
  const [dailyGoalInput, setDailyGoalInput] = useState("10");
  const [dailyProgress, setDailyProgress] = useState({});

  const wordPanelRef = useRef(null);
  const selectionDebounceRef = useRef(null);

  useEffect(() => {
    async function loadAppData() {
      try {
        const storedBooksMeta = localStorage.getItem(STORAGE_KEYS.booksMeta);
        const storedWords = localStorage.getItem(STORAGE_KEYS.savedWords);
        const storedProgress = localStorage.getItem(STORAGE_KEYS.readingProgress);
        const storedThemeMode = localStorage.getItem(STORAGE_KEYS.themeMode);
        const storedDailyGoal = localStorage.getItem(STORAGE_KEYS.dailyGoal);
        const storedDailyProgress = localStorage.getItem(
          STORAGE_KEYS.dailyProgress
        );

        if (storedBooksMeta) {
          setBooks(JSON.parse(storedBooksMeta));
        }

        if (storedWords) {
          const parsedWords = JSON.parse(storedWords);
          setSavedWords(sanitizeSavedWords(parsedWords));
        }

        if (storedProgress) {
          setReadingProgress(JSON.parse(storedProgress));
        }

        if (storedThemeMode) {
          setThemeMode(storedThemeMode);
        }

        if (storedDailyGoal) {
          const parsedGoal = Number(storedDailyGoal);
          if (!Number.isNaN(parsedGoal) && parsedGoal > 0) {
            setDailyGoal(parsedGoal);
            setDailyGoalInput(String(parsedGoal));
          }
        }

        if (storedDailyProgress) {
          setDailyProgress(JSON.parse(storedDailyProgress));
        }
      } catch (error) {
        console.error("Failed loading app data", error);
      } finally {
        setIsLoading(false);
      }
    }

    loadAppData();
  }, []);

  useEffect(() => {
    function updateReaderPageWidth() {
      const isMobile = window.innerWidth <= 640;
      if (isMobile) {
        setReaderPageWidth(Math.max(260, window.innerWidth - 12));
      } else {
        setReaderPageWidth(620);
      }
    }

    updateReaderPageWidth();
    window.addEventListener("resize", updateReaderPageWidth);

    return () => {
      window.removeEventListener("resize", updateReaderPageWidth);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (selectionDebounceRef.current) {
        clearTimeout(selectionDebounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(STORAGE_KEYS.booksMeta, JSON.stringify(books));
    }
  }, [books, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      const sanitizedWords = sanitizeSavedWords(savedWords);
      localStorage.setItem(STORAGE_KEYS.savedWords, JSON.stringify(sanitizedWords));

      if (JSON.stringify(savedWords) !== JSON.stringify(sanitizedWords)) {
        setSavedWords(sanitizedWords);
      }
    }
  }, [savedWords, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(
        STORAGE_KEYS.readingProgress,
        JSON.stringify(readingProgress)
      );
    }
  }, [readingProgress, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(STORAGE_KEYS.themeMode, themeMode);
    }
  }, [themeMode, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(STORAGE_KEYS.dailyGoal, String(dailyGoal));
    }
  }, [dailyGoal, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem(
        STORAGE_KEYS.dailyProgress,
        JSON.stringify(dailyProgress)
      );
    }
  }, [dailyProgress, isLoading]);

  useEffect(() => {
    if (!selectedBook) return;

    setReadingProgress((prev) => ({
      ...prev,
      [selectedBook.id]: {
        currentPage: pageNumber,
        totalPages: numPages || prev[selectedBook.id]?.totalPages || null,
      },
    }));
  }, [pageNumber, selectedBook, numPages]);

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === "Escape") {
        closeSelectedWordPanel();
      }
    }

    if (selectedWordData) {
      window.addEventListener("keydown", handleEscape);
    }

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedWordData]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (!selectedWordData) return;

      if (wordPanelRef.current?.contains(event.target)) {
        return;
      }

      closeSelectedWordPanel();
    }

    if (selectedWordData) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [selectedWordData]);

  function closeSelectedWordPanel() {
    setSelectedWordData(null);
    setSaveButtonState("idle");
    window.getSelection()?.removeAllRanges();
  }

  function onDocumentLoadSuccess({ numPages }) {
    setNumPages(numPages);

    if (selectedBook) {
      setReadingProgress((prev) => ({
        ...prev,
        [selectedBook.id]: {
          currentPage: pageNumber,
          totalPages: numPages,
        },
      }));
    }
  }

  async function uploadBook(e) {
    const file = e.target.files[0];
    if (!file) return;

    const id = Date.now().toString();

    const newBook = {
      id,
      name: file.name,
      createdAt: Date.now(),
    };

    try {
      await localforage.setItem(`book_file_${id}`, file);
      setBooks((prev) => [newBook, ...prev]);
      setScreen("library");
    } catch (error) {
      console.error("Failed to save book file", error);
    }

    e.target.value = "";
  }

  async function openBook(book) {
    try {
      let fileSource;
      if (book.isBuiltIn && book.filePath) {
        fileSource = book.filePath;
      } else {
        fileSource = await localforage.getItem(`book_file_${book.id}`);
      }
      if (!fileSource) return;

      const savedPage = readingProgress[book.id]?.currentPage || 1;

      setSelectedBook(book);
      setPdfFile(fileSource);
      setPageNumber(savedPage);
      setSelectedWordData(null);
      setSaveButtonState("idle");
      setPageScale(1);
      setScreen("reader");
    } catch (error) {
      console.error("Failed to open book", error);
    }
  }

  async function openLastBook() {
    if (!lastReadBook) {
      setScreen("library");
      return;
    }

    await openBook(lastReadBook);
  }

  function handleTextSelection(e) {
    const isTouch = e?.pointerType === "touch" || e?.type === "touchend";
    const readAndProcess = () => {
      const rawText = window.getSelection()?.toString() || "";
      processSelection(rawText);
    };

    if (selectionDebounceRef.current) {
      clearTimeout(selectionDebounceRef.current);
    }

    if (isTouch) {
      selectionDebounceRef.current = setTimeout(readAndProcess, 0);
    } else {
      readAndProcess();
    }
  }

  async function processSelection(rawText) {
    const text = cleanSelectedWord(rawText);

    if (!text || text.includes(" ") || !isSingleValidWord(text)) return;

    try {
      const dictionaryResponse = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(
          text
        )}`
      );
      const dictionaryData = await dictionaryResponse.json();

      const definition =
        dictionaryData?.[0]?.meanings?.[0]?.definitions?.[0]?.definition ||
        "No definition found";

      const translationResponse = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          text
        )}&langpair=en|he`
      );
      const translationData = await translationResponse.json();

      const translation =
        translationData?.responseData?.translatedText || "לא נמצא תרגום";

      setSelectedWordData({
        word: text,
        translation,
        definition,
      });

      const alreadyExists = savedWords.some(
        (item) =>
          normalizeWordForCompare(item.word) === normalizeWordForCompare(text)
      );

      setSaveButtonState(alreadyExists ? "saved" : "idle");
      window.getSelection()?.removeAllRanges();
    } catch (error) {
      setSelectedWordData({
        word: text,
        translation: "לא נמצא תרגום",
        definition: "No definition found",
      });
      setSaveButtonState("idle");
      window.getSelection()?.removeAllRanges();
    }
  }

  function incrementDailyProgress() {
    const todayKey = getTodayKey();

    setDailyProgress((prev) => ({
      ...prev,
      [todayKey]: (prev[todayKey] || 0) + 1,
    }));
  }

  function saveCurrentWord() {
    if (!selectedWordData) return;

    const cleanedWord = cleanSelectedWord(selectedWordData.word);
    const normalizedWord = normalizeWordForCompare(cleanedWord);

    if (!normalizedWord) return;

    let didAddWord = false;

    setSavedWords((prev) => {
      const alreadyExists = prev.some(
        (item) => normalizeWordForCompare(item.word) === normalizedWord
      );

      if (alreadyExists) {
        return prev;
      }

      didAddWord = true;

      return sanitizeSavedWords([
        {
          ...selectedWordData,
          word: cleanedWord,
        },
        ...prev,
      ]);
    });

    if (didAddWord) {
      incrementDailyProgress();
    }

    setSaveButtonState("saved");
  }

  function deleteSavedWord(wordToDelete) {
    const normalizedDeleteWord = normalizeWordForCompare(wordToDelete);

    setSavedWords((prev) =>
      prev.filter(
        (item) => normalizeWordForCompare(item.word) !== normalizedDeleteWord
      )
    );

    if (
      selectedWordData &&
      normalizeWordForCompare(selectedWordData.word) === normalizedDeleteWord
    ) {
      setSaveButtonState("idle");
    }
  }

  async function deleteBook(bookId) {
    try {
      await localforage.removeItem(`book_file_${bookId}`);

      setBooks((prev) => prev.filter((book) => book.id !== bookId));

      setReadingProgress((prev) => {
        const updated = { ...prev };
        delete updated[bookId];
        return updated;
      });

      if (selectedBook?.id === bookId) {
        setSelectedBook(null);
        setPdfFile(null);
        setNumPages(null);
        setPageNumber(1);
        setSelectedWordData(null);
        setSaveButtonState("idle");
        setScreen("library");
      }
    } catch (error) {
      console.error("Failed to delete book", error);
    }
  }

  function triggerPageFlip(direction) {
    setPageFlipDirection(direction);
    setPageFlipKey((prev) => prev + 1);
  }

  function goToPreviousPage() {
    if (pageNumber <= 1) return;
    triggerPageFlip("backward");
    setPageNumber((prev) => prev - 1);
    closeSelectedWordPanel();
  }

  function goToNextPage() {
    if (pageNumber >= numPages) return;
    triggerPageFlip("forward");
    setPageNumber((prev) => prev + 1);
    closeSelectedWordPanel();
  }

  function getBookSavedPage(bookId) {
    return readingProgress[bookId]?.currentPage || null;
  }

  function getBookProgressPercent(bookId) {
    const progressData = readingProgress[bookId];
    if (!progressData?.currentPage || !progressData?.totalPages) return 0;

    return Math.round(
      (progressData.currentPage / progressData.totalPages) * 100
    );
  }

  function goToReaderScreen() {
    if (!selectedBook || !pdfFile) {
      setScreen("library");
      return;
    }

    setScreen("reader");
  }

  function zoomOut() {
    setPageScale((prev) => Math.max(0.8, Number((prev - 0.1).toFixed(1))));
  }

  function zoomIn() {
    setPageScale((prev) => Math.min(1.8, Number((prev + 0.1).toFixed(1))));
  }

  function resetZoom() {
    setPageScale(1);
  }

  function speakSelectedWord() {
    if (!selectedWordData?.word || !("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(selectedWordData.word);
    utterance.lang = "en-US";
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  }

  function toggleThemeMode() {
    setThemeMode((prev) => (prev === "light" ? "dark" : "light"));
  }

  function saveDailyGoal() {
    const parsedValue = Number(dailyGoalInput);

    if (Number.isNaN(parsedValue) || parsedValue <= 0) {
      setDailyGoalInput(String(dailyGoal));
      return;
    }

    setDailyGoal(parsedValue);
  }

  const displayBooks = useMemo(
    () => [...DEFAULT_BOOKS, ...books],
    [books]
  );

  const lastReadBook = useMemo(() => {
    if (!displayBooks.length) return null;

    const booksWithProgress = displayBooks.filter(
      (book) => readingProgress[book.id]?.currentPage
    );

    if (!booksWithProgress.length) return displayBooks[0];

    return [...booksWithProgress].sort(
      (a, b) =>
        (readingProgress[b.id]?.currentPage || 0) -
        (readingProgress[a.id]?.currentPage || 0)
    )[0];
  }, [displayBooks, readingProgress]);

  const progressPercent = useMemo(() => {
    if (!numPages) return 0;
    return Math.round((pageNumber / numPages) * 100);
  }, [pageNumber, numPages]);

  const savedWordsNormalizedSet = useMemo(() => {
    const set = new Set();
    savedWords.forEach((item) => {
      const norm = normalizeWordForCompare(item.word);
      if (norm) set.add(norm);
    });
    return set;
  }, [savedWords]);

  const customTextRenderer = useCallback(
    ({ str }) => {
      if (!str || savedWordsNormalizedSet.size === 0) return str;
      const parts = str.split(/([A-Za-z]+)/);
      let result = "";
      for (const part of parts) {
        if (
          /^[A-Za-z]+$/.test(part) &&
          savedWordsNormalizedSet.has(normalizeWordForCompare(part))
        ) {
          result +=
            '<span class="saved-word-highlight">' + escapeHtml(part) + "</span>";
        } else {
          result += escapeHtml(part);
        }
      }
      return result;
    },
    [savedWordsNormalizedSet]
  );

  const currentQuizWord = quizWords[quizCurrentIndex] || null;

  const quizOptions = useMemo(() => {
    if (!currentQuizWord || !savedWords.length) return [];
    const correctWord = currentQuizWord.word;
    const wrongCandidates = savedWords
      .filter((w) => w.word !== correctWord)
      .map((w) => w.word);
    const wrongOptions = shuffleArray(wrongCandidates).slice(0, 3);
    const allOptions = shuffleArray([correctWord, ...wrongOptions]);
    return allOptions;
  }, [currentQuizWord, savedWords]);

  const todayKey = getTodayKey();
  const todayWordsLearned = dailyProgress[todayKey] || 0;
  const dailyGoalPercent = Math.min(
    100,
    Math.round((todayWordsLearned / dailyGoal) * 100)
  );

  function startQuiz(amount) {
    if (!savedWords.length) return;

    const shuffled = shuffleArray(savedWords);
    const selectedAmount =
      amount === "all" ? shuffled.length : Math.min(amount, shuffled.length);

    const wordsForQuiz = shuffled.slice(0, selectedAmount);

    setQuizWords(wordsForQuiz);
    setQuizCurrentIndex(0);
    setQuizAnswer("");
    setQuizFeedback(null);
    setQuizScore(0);
    setQuizFinished(false);
    setQuizSelectedOption(null);
    setScreen("quiz");
  }

  function selectQuizOption(optionWord) {
    if (!currentQuizWord || quizFeedback) return;

    const isCorrect =
      optionWord.toLowerCase().trim() ===
      currentQuizWord.word.toLowerCase().trim();

    setQuizSelectedOption(optionWord);
    if (isCorrect) {
      setQuizScore((prev) => prev + 1);
      setQuizFeedback({
        type: "correct",
        message: "נכון מאוד",
      });
    } else {
      setQuizFeedback({
        type: "wrong",
        message: `לא מדויק. התשובה הנכונה: ${currentQuizWord.word}`,
      });
    }
  }

  function goToNextQuizQuestion() {
    if (quizCurrentIndex >= quizWords.length - 1) {
      setQuizFinished(true);
      setQuizFeedback(null);
      setQuizSelectedOption(null);
      return;
    }

    setQuizCurrentIndex((prev) => prev + 1);
    setQuizAnswer("");
    setQuizFeedback(null);
    setQuizSelectedOption(null);
  }

  if (isLoading) {
    return <div className="loading-screen">טוען...</div>;
  }

  return (
    <div className={`app theme-${themeMode}`}>
      {screen === "home" && (
        <div className="home-screen">
          <div className="home-shell">
            <header className="home-header">
              <span className="home-header-welcome">Welcome</span>
              <div className="home-header-actions">
                <button
                  className="home-header-icon-btn"
                  onClick={toggleThemeMode}
                  aria-label={themeMode === "light" ? "Dark mode" : "Light mode"}
                >
                  {themeMode === "light" ? "🌙" : "☀"}
                </button>
                <span className="home-header-icon" aria-hidden="true">
                  🔔
                </span>
                <span className="home-header-avatar" aria-hidden="true">
                  👤
                </span>
              </div>
            </header>

            <section className="home-hero">
              <div className="home-hero-bg" />
              <h1 className="home-hero-headline">
                Read English.
                <br />
                Build Vocabulary.
              </h1>
              {lastReadBook ? (
                <div className="home-hero-cta">
                  <button
                    className="home-hero-button primary-button"
                    onClick={openLastBook}
                  >
                    Continue Reading
                  </button>
                  <p className="home-hero-progress">
                    Page{" "}
                    {readingProgress[lastReadBook.id]?.currentPage || 1} of{" "}
                    {readingProgress[lastReadBook.id]?.totalPages || "—"}
                  </p>
                </div>
              ) : (
                <div className="home-hero-cta">
                  <button
                    className="home-hero-button primary-button"
                    onClick={() => setScreen("library")}
                  >
                    Open Library
                  </button>
                </div>
              )}
            </section>

            <div className="home-category-grid">
              <button
                className="home-category-card home-category-library"
                onClick={() => setScreen("library")}
              >
                <span className="home-category-icon">📚</span>
                <h3 className="home-category-title">Library</h3>
                <p className="home-category-subtitle">Browse your books</p>
              </button>
              <button
                className="home-category-card home-category-quizzes"
                onClick={() => setScreen("quizzes")}
              >
                <span className="home-category-icon">🧠</span>
                <h3 className="home-category-title">Quizzes</h3>
                <p className="home-category-subtitle">Practice your saved words</p>
              </button>
              <button
                className="home-category-card home-category-vocabulary"
                onClick={() => setScreen("vocabulary")}
              >
                <span className="home-category-icon">📖</span>
                <h3 className="home-category-title">Vocabulary</h3>
                <p className="home-category-subtitle">Track your progress</p>
              </button>
            </div>

            <div className="home-daily-goal-card">
              <h3 className="home-daily-goal-title">Daily Goal</h3>
              <p className="home-daily-goal-text">
                {todayWordsLearned} of {dailyGoal} words today
              </p>
              <div className="home-daily-goal-bar">
                <div
                  className="home-daily-goal-fill"
                  style={{ width: `${dailyGoalPercent}%` }}
                />
              </div>
            </div>

            <div className="home-recent-words-card">
              <div className="home-recent-words-header">
                <h3 className="home-recent-words-title">Recent Words</h3>
                <button
                  className="home-recent-words-link"
                  onClick={() => setScreen("vocabulary")}
                >
                  View All
                </button>
              </div>
              {savedWords.length > 0 ? (
                <ul className="home-recent-words-list">
                  {[...savedWords]
                    .reverse()
                    .slice(0, 5)
                    .map((item, index) => (
                      <li key={`${item.word}-${index}`} className="home-recent-word">
                        {item.word} — {item.translation}
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="home-recent-words-empty">
                  No words saved yet. Start reading to add words.
                </p>
              )}
            </div>

            <label className="home-upload-cta primary-button upload-inline">
              Upload PDF
              <input
                type="file"
                accept="application/pdf"
                onChange={uploadBook}
                hidden
              />
            </label>
          </div>
        </div>
      )}

      {screen === "library" && (
        <div className="library-screen">
          <div className="library-shell">
            <header className="library-header">
              <h1 className="library-title">Your Library</h1>
              <div className="library-header-actions">
                <button
                  className="library-header-icon-btn"
                  onClick={toggleThemeMode}
                  aria-label={themeMode === "light" ? "Dark mode" : "Light mode"}
                >
                  {themeMode === "light" ? "🌙" : "☀"}
                </button>
                <button
                  className="library-header-icon-btn"
                  onClick={() => setScreen("home")}
                  aria-label="Home"
                >
                  🏠
                </button>
                <button
                  className="library-header-icon-btn"
                  onClick={() => setScreen("vocabulary")}
                  aria-label="Vocabulary"
                >
                  📖
                </button>
                <button
                  className="library-header-icon-btn"
                  onClick={() => setScreen("quizzes")}
                  aria-label="Quizzes"
                >
                  🧠
                </button>
              </div>
            </header>

            <div className="library-hero-card">
              <h2 className="library-hero-title">Your Reading Collection</h2>
              <p className="library-hero-subtitle">
                Add PDFs to build your personal library. Read, highlight words,
                and grow your vocabulary.
              </p>
              <label className="library-add-book-cta">
                <span className="library-add-book-icon">+</span>
                <span className="library-add-book-label">Add Book</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={uploadBook}
                  hidden
                />
              </label>
            </div>

            {lastReadBook && (
              <div
                className="library-continue-card"
                onClick={openLastBook}
              >
                <div className="library-continue-left">
                  <div className="library-continue-label">CONTINUE READING</div>
                  <div className="library-continue-book-name">
                    {lastReadBook.name}
                  </div>
                  <div className="library-continue-meta">
                    Page {readingProgress[lastReadBook.id]?.currentPage || 1}
                    {readingProgress[lastReadBook.id]?.totalPages && (
                      <>
                        {" "}
                        / {readingProgress[lastReadBook.id].totalPages} ·{" "}
                        {getBookProgressPercent(lastReadBook.id)}% read
                      </>
                    )}
                  </div>
                </div>
                <div className="library-continue-arrow">→</div>
              </div>
            )}

            <div className="library-books-section">
              <div className="library-books-header">
                <h3 className="library-books-title">My Books</h3>
                <span className="library-books-count">{displayBooks.length} books</span>
              </div>

              <div className="library-book-grid">
                {displayBooks.map((book, index) => {
                  const savedPage = getBookSavedPage(book.id);
                  const bookProgressPercent = getBookProgressPercent(book.id);
                  const totalPages =
                    readingProgress[book.id]?.totalPages || null;
                  const levelLabels = [
                    "Beginner",
                    "Intermediate",
                    "Advanced",
                  ];
                  const level =
                    levelLabels[index % levelLabels.length];

                  return (
                    <div
                      key={book.id}
                      className="library-book-card"
                      onClick={() => openBook(book)}
                    >
                      {!book.isBuiltIn && (
                        <button
                          className="delete-chip"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBook(book.id);
                          }}
                        >
                          Delete
                        </button>
                      )}

                      <div className="library-book-cover">
                        <span className="library-book-cover-icon">📘</span>
                      </div>

                      <div className="library-book-level-badge">{level}</div>

                      <div className="library-book-name">{book.name}</div>

                      <div className="library-book-progress">
                        <div className="library-book-progress-meta">
                          {savedPage && totalPages ? (
                            <>
                              Page {savedPage} / {totalPages}
                            </>
                          ) : savedPage ? (
                            <>Page {savedPage}</>
                          ) : (
                            "Not started"
                          )}
                        </div>
                        {totalPages && (
                          <div className="library-book-progress-percent">
                            {bookProgressPercent}% read
                          </div>
                        )}
                        <div className="library-book-progress-bar">
                          <div
                            className="library-book-progress-fill"
                            style={{ width: `${bookProgressPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}

                <label className="library-add-book-card">
                  <span className="library-add-book-card-icon">+</span>
                  <span className="library-add-book-card-label">Add Book</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={uploadBook}
                    hidden
                  />
                </label>
              </div>

              {displayBooks.length === 0 && (
                <p className="library-empty-hint">
                  No books yet. Tap Add Book above to upload a PDF.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {screen === "reader" && (
        <div className="reader-screen">
          <div className="reader-topbar">
            <button
              className="ghost-button"
              onClick={() => setScreen("library")}
            >
              ← חזרה לספרייה
            </button>

            <div className="reader-title-block">
              <div className="eyebrow">READING MODE</div>
              <div className="reader-book-title">
                {selectedBook ? selectedBook.name : "קריאה"}
              </div>
              {selectedBook && (
                <div className="reader-bookmark-line">
                  🔖 סימנייה שמורה בעמוד {pageNumber}
                </div>
              )}
            </div>

            <button
              className="ghost-button"
              onClick={() => setScreen("vocabulary")}
            >
              אוצר מילים
            </button>
          </div>

          <div className="reader-controls-section">
            <input
              type="checkbox"
              id="mobile-controls-toggle"
              className="mobile-controls-checkbox"
              aria-label="פתח/סגור בקרות"
            />
            <label
              className="reader-controls-compact"
              htmlFor="mobile-controls-toggle"
              aria-label="פתח/סגור בקרות ניווט וזום"
            >
              <span className="reader-compact-page">
                {pageNumber} / {numPages || 0}
              </span>
              <div className="reader-compact-progress-bar">
                <div
                  className="reader-compact-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="reader-controls-expand-icon" aria-hidden="true" />
            </label>

            <div className="reading-progress-strip">
              <div className="reading-progress-top">
                <div className="reading-progress-meta">
                  <span>עמוד {pageNumber}</span>
                  <span>מתוך {numPages || 0}</span>
                </div>

                <div className="reading-progress-percent">
                  {progressPercent}% הושלם
                </div>
              </div>

              <div className="reading-progress-bar">
                <div
                  className="reading-progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="reader-controls-bar">
            <button
              disabled={pageNumber <= 1}
              onClick={goToPreviousPage}
              className="nav-button"
            >
              עמוד קודם
            </button>

            <div className="page-badge">
              {pageNumber} / {numPages || 0}
            </div>

            <button
              className={`highlight-toggle-button ${highlightSavedWords ? "active-highlight-toggle" : ""}`}
              onClick={() => setHighlightSavedWords((v) => !v)}
              title="Highlight saved words"
              aria-pressed={highlightSavedWords}
            >
              {highlightSavedWords ? "✓ " : ""}Highlight saved words
            </button>

            <div className="zoom-controls">
              <button className="zoom-button" onClick={zoomOut}>
                A-
              </button>
              <div className="zoom-indicator">{Math.round(pageScale * 100)}%</div>
              <button className="zoom-button" onClick={zoomIn}>
                A+
              </button>
              <button className="zoom-reset-button" onClick={resetZoom}>
                איפוס
              </button>
            </div>

            <button
              disabled={pageNumber >= numPages}
              onClick={goToNextPage}
              className="nav-button"
            >
              עמוד הבא
            </button>
          </div>
          </div>

          {selectedWordData && (
            <div className="word-panel" ref={wordPanelRef}>
              <div className="word-panel-left">
                <div className="word-chip">SELECTED WORD</div>
                <div className="selected-word-word-row">
                  <div className="selected-word-word">{selectedWordData.word}</div>
                  <button
                    className="pronounce-button"
                    onClick={speakSelectedWord}
                    title="השמע הגייה"
                  >
                    🔊
                  </button>
                </div>
                <div className="selected-word-translation">
                  {selectedWordData.translation}
                </div>
                <div className="selected-word-definition">
                  {selectedWordData.definition}
                </div>
              </div>

              <div className="word-panel-right">
                <button
                  className={`save-word-button ${
                    saveButtonState === "saved" ? "saved-state" : ""
                  }`}
                  onClick={saveCurrentWord}
                >
                  {saveButtonState === "saved" ? "✓ מילה שמורה" : "⭐ שמור מילה"}
                </button>
              </div>
            </div>
          )}

          <div className="reader-body">
            {pdfFile ? (
              <div
                className="reader-paper-area"
                onMouseUp={handleTextSelection}
                onPointerUp={handleTextSelection}
                onTouchEnd={handleTextSelection}
              >
                <div
                  key={`${pageNumber}-${pageFlipKey}`}
                  className={`page-transition-card ${
                    pageFlipDirection === "forward"
                      ? "page-flip-forward"
                      : "page-flip-backward"
                  }`}
                >
                  <Document file={pdfFile} onLoadSuccess={onDocumentLoadSuccess}>
                    <Page
                      pageNumber={pageNumber}
                      width={readerPageWidth * pageScale}
                      customTextRenderer={
                        highlightSavedWords && savedWords.length > 0
                          ? customTextRenderer
                          : undefined
                      }
                    />
                  </Document>
                </div>
              </div>
            ) : (
              <div className="empty-reader">בחר ספר כדי להתחיל לקרוא</div>
            )}
          </div>
        </div>
      )}

      {screen === "vocabulary" && (
        <div className="vocabulary-screen">
          <div className="vocabulary-shell">
            <header className="vocabulary-header">
              <h1 className="vocabulary-title">אוצר המילים שלך</h1>
              <div className="vocabulary-header-actions">
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={toggleThemeMode}
                  aria-label={themeMode === "light" ? "Dark mode" : "Light mode"}
                >
                  {themeMode === "light" ? "🌙" : "☀"}
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={() => setScreen("home")}
                  aria-label="Home"
                >
                  🏠
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={goToReaderScreen}
                  aria-label="Reader"
                >
                  📖
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={() => setScreen("library")}
                  aria-label="Library"
                >
                  📚
                </button>
              </div>
            </header>

            <div className="vocabulary-words-section">
              <div className="vocabulary-words-header">
                <h3 className="vocabulary-words-title">מילים ששמרת</h3>
                <span className="vocabulary-words-count">
                  {savedWords.length} מילים
                </span>
              </div>

              {savedWords.length === 0 ? (
                <div className="vocabulary-empty-card">
                  עדיין לא שמרת מילים. סמן מילה במסך הקריאה ולחץ על "שמור מילה".
                </div>
              ) : (
                <div className="vocabulary-grid">
                  {savedWords.map((item, index) => (
                    <div key={`${item.word}-${index}`} className="vocab-card">
                      <button
                        className="delete-chip"
                        onClick={() => deleteSavedWord(item.word)}
                      >
                        מחק
                      </button>
                      <div className="vocab-word">{item.word}</div>
                      <div className="vocab-translation">{item.translation}</div>
                      <div className="vocab-definition">{item.definition}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {screen === "quizzes" && (
        <div className="quizzes-screen">
          <div className="quizzes-shell">
            <header className="quizzes-header">
              <h1 className="quizzes-title">Vocabulary Quiz</h1>
              <div className="quizzes-header-actions">
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={toggleThemeMode}
                  aria-label={themeMode === "light" ? "Dark mode" : "Light mode"}
                >
                  {themeMode === "light" ? "🌙" : "☀"}
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={() => setScreen("home")}
                  aria-label="Home"
                >
                  🏠
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={() => setScreen("vocabulary")}
                  aria-label="Vocabulary"
                >
                  📖
                </button>
                <button
                  className="vocabulary-header-icon-btn"
                  onClick={() => setScreen("library")}
                  aria-label="Library"
                >
                  📚
                </button>
              </div>
            </header>

            <div className="quizzes-hero-card">
              <h2 className="quizzes-hero-title">Vocabulary Quiz</h2>
              <p className="quizzes-hero-subtitle">
                Test your knowledge of saved words
              </p>
              {savedWords.length > 0 ? (
                <div className="quizzes-size-actions">
                  <button
                    className="quizzes-size-btn"
                    onClick={() => startQuiz(5)}
                  >
                    5 words
                  </button>
                  <button
                    className="quizzes-size-btn"
                    onClick={() => startQuiz(10)}
                  >
                    10 words
                  </button>
                  <button
                    className="quizzes-size-btn quizzes-size-btn-primary"
                    onClick={() => startQuiz("all")}
                  >
                    All words
                  </button>
                </div>
              ) : (
                <p className="quizzes-empty-message">
                  Save some words first to take a quiz.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {screen === "quiz" && (
        <div className="quiz-screen">
          <div className="quiz-shell">
            <div className="quiz-header-card">
              <h1 className="quiz-header-title">Vocabulary Quiz</h1>
              <div className="quiz-header-actions">
                <button className="ghost-button" onClick={toggleThemeMode}>
                  {themeMode === "light" ? "🌙 Dark" : "☀ Light"}
                </button>
                <button
                  className="ghost-button"
                  onClick={() => setScreen("quizzes")}
                >
                  Back to Quizzes
                </button>
              </div>
            </div>

            {!quizFinished && currentQuizWord && (
              <div className="quiz-card">
                <div className="quiz-progress-line">
                  Question {quizCurrentIndex + 1} of {quizWords.length}
                </div>

                <div className="quiz-word-label">
                  What is the English word for:
                </div>
                <div className="quiz-main-word">{currentQuizWord.translation}</div>

                <div className="quiz-options">
                  {quizOptions.map((option) => {
                    const isCorrect =
                      option.toLowerCase().trim() ===
                      currentQuizWord.word.toLowerCase().trim();
                    const isSelected = quizSelectedOption === option;
                    const showCorrect =
                      quizFeedback && isCorrect;
                    const showWrong =
                      quizFeedback && isSelected && !isCorrect;

                    return (
                      <button
                        key={option}
                        className={`quiz-option-btn ${
                          showCorrect ? "quiz-option-correct" : ""
                        } ${showWrong ? "quiz-option-wrong" : ""} ${
                          quizFeedback ? "quiz-option-disabled" : ""
                        }`}
                        onClick={() => selectQuizOption(option)}
                        disabled={!!quizFeedback}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>

                {quizFeedback && (
                  <>
                    <div
                      className={`quiz-feedback ${
                        quizFeedback.type === "correct"
                          ? "quiz-feedback-correct"
                          : "quiz-feedback-wrong"
                      }`}
                    >
                      {quizFeedback.message}
                    </div>

                    <button
                      className="primary-button"
                      onClick={goToNextQuizQuestion}
                    >
                      Next question
                    </button>
                  </>
                )}
              </div>
            )}

            {quizFinished && (
              <div className="quiz-result-card">
                <div className="quiz-result-label">FINISHED</div>
                <h2>
                  You got {quizScore} / {quizWords.length} correct
                </h2>
                <p>You can start again with a new set of words anytime.</p>

                <div className="quiz-result-actions">
                  <button
                    className="primary-button"
                    onClick={() => setScreen("quizzes")}
                  >
                    Back to Quizzes
                  </button>
                  <button
                    className="ghost-button"
                    onClick={() => startQuiz("all")}
                  >
                    Start new quiz
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;