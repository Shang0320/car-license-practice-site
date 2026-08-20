"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Question = {
  id: string;
  number: number;
  source: string;
  section: string;
  category: string;
  prompt: string;
  options: string[];
  answer: number;
  images: string[];
};

type QuestionStat = { attempts: number; correct: number; wrong: number };
type StoredProgress = {
  stats: Record<string, QuestionStat>;
  favorites: string[];
};

type ChapterSession = {
  questionIds: string[];
  currentIndex: number;
  selectedAnswer: number | null;
  correct: number;
  wrong: number;
  section: string;
  category: string;
  order: "sequence" | "random";
  updatedAt: string;
};

type Screen = "home" | "setup" | "quiz" | "memorize" | "result";
type Mode = "chapter" | "random" | "smart" | "exam" | "favorite" | "wrong" | "hard" | "fragile" | "memorize";

const EMPTY_PROGRESS: StoredProgress = { stats: {}, favorites: [] };
const ASSET_BASE = import.meta.env.BASE_URL || "/";

function assetUrl(path: string) {
  return `${ASSET_BASE}${path.replace(/^\/+/, "")}`;
}

const MODE_COPY: Record<Mode, { title: string; icon: string; description: string }> = {
  chapter: { title: "章節練習", icon: "📖", description: "選定範圍與分類後完成全部題目，進度可隨時續做。" },
  random: { title: "全庫隨機", icon: "🎲", description: "從 1,100 題完整題庫中隨機抽題。" },
  smart: { title: "智慧出題", icon: "🧠", description: "優先安排答錯、較少練習與尚未作答的題目。" },
  exam: { title: "全真模擬考", icon: "📝", description: "50 題、30 分鐘，交卷後公布成績與答案。" },
  favorite: { title: "收藏題複習", icon: "⭐", description: "集中複習你點選收藏的題目。" },
  wrong: { title: "錯題複習", icon: "📕", description: "所有曾經答錯的題目都會累積在這裡。" },
  hard: { title: "常錯題特訓", icon: "🔥", description: "累計答錯 5 次以上的題目集中訓練。" },
  fragile: { title: "易錯題總複習", icon: "🛟", description: "曾答錯至少 1 次的題目，可不限次重練。" },
  memorize: { title: "一頁式背誦", icon: "📚", description: "可選全部題目或指定章節，依題號順序背誦。" },
};

function shuffled<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function countLabel(value: number) {
  return value.toLocaleString("zh-TW");
}

export default function Home() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState<Mode>("chapter");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [fontScale, setFontScale] = useState(1);
  const [progress, setProgress] = useState<StoredProgress>(EMPTY_PROGRESS);
  const [selectedSection, setSelectedSection] = useState("全部題目");
  const [selectedCategory, setSelectedCategory] = useState("全部分類");
  const [order, setOrder] = useState<"sequence" | "random">("sequence");
  const [questionCount, setQuestionCount] = useState(20);
  const [activeQuestions, setActiveQuestions] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, number>>({});
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionWrong, setSessionWrong] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30 * 60);
  const [notice, setNotice] = useState("");
  const [chapterSession, setChapterSession] = useState<ChapterSession | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(assetUrl("questions.json")).then((response) => response.json()),
      Promise.resolve(localStorage.getItem("driver-quiz-progress")),
      Promise.resolve(localStorage.getItem("driver-quiz-theme")),
      Promise.resolve(localStorage.getItem("driver-quiz-chapter-session")),
    ]).then(([data, stored, storedTheme, storedChapter]) => {
      setQuestions(data as Question[]);
      if (stored) {
        try { setProgress(JSON.parse(stored)); } catch { /* ignore invalid local data */ }
      }
      if (storedTheme === "dark") setTheme("dark");
      if (storedChapter) {
        try { setChapterSession(JSON.parse(storedChapter)); } catch { localStorage.removeItem("driver-quiz-chapter-session"); }
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (loading) return;
    localStorage.setItem("driver-quiz-progress", JSON.stringify(progress));
  }, [progress, loading]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("driver-quiz-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (loading || mode !== "chapter" || screen !== "quiz" || !activeQuestions.length) return;
    const saved: ChapterSession = {
      questionIds: activeQuestions.map((question) => question.id),
      currentIndex,
      selectedAnswer,
      correct: sessionCorrect,
      wrong: sessionWrong,
      section: selectedSection,
      category: selectedCategory,
      order,
      updatedAt: new Date().toISOString(),
    };
    setChapterSession(saved);
    localStorage.setItem("driver-quiz-chapter-session", JSON.stringify(saved));
  }, [loading, mode, screen, activeQuestions, currentIndex, selectedAnswer, sessionCorrect, sessionWrong, selectedSection, selectedCategory, order]);

  const sections = useMemo(() => ["全部題目", ...Array.from(new Set(questions.map((q) => q.section)))], [questions]);
  const categories = useMemo(() => {
    const scoped = selectedSection === "全部題目" ? questions : questions.filter((q) => q.section === selectedSection);
    return ["全部分類", ...Array.from(new Set(scoped.map((q) => q.category)))];
  }, [questions, selectedSection]);

  const totals = useMemo(() => {
    const stats = Object.values(progress.stats);
    const attempts = stats.reduce((sum, item) => sum + item.attempts, 0);
    const correct = stats.reduce((sum, item) => sum + item.correct, 0);
    const wrongIds = Object.entries(progress.stats).filter(([, item]) => item.wrong > 0).length;
    return {
      practiced: stats.length,
      attempts,
      accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
      favorites: progress.favorites.length,
      wrong: wrongIds,
      hard: Object.values(progress.stats).filter((item) => item.wrong >= 5).length,
      fragile: wrongIds,
    };
  }, [progress]);

  const candidateQuestions = useCallback((requestedMode: Mode) => {
    if (requestedMode === "favorite") return questions.filter((q) => progress.favorites.includes(q.id));
    if (requestedMode === "wrong" || requestedMode === "fragile") return questions.filter((q) => (progress.stats[q.id]?.wrong ?? 0) >= 1);
    if (requestedMode === "hard") return questions.filter((q) => (progress.stats[q.id]?.wrong ?? 0) >= 5);
    if (requestedMode === "smart") {
      return [...questions].sort((a, b) => {
        const aStat = progress.stats[a.id];
        const bStat = progress.stats[b.id];
        const aScore = (aStat?.wrong ?? 0) * 5 - (aStat?.correct ?? 0) - (aStat?.attempts ?? 0) * 0.1;
        const bScore = (bStat?.wrong ?? 0) * 5 - (bStat?.correct ?? 0) - (bStat?.attempts ?? 0) * 0.1;
        return bScore - aScore;
      });
    }
    return questions;
  }, [questions, progress]);

  function chooseMode(nextMode: Mode) {
    setMode(nextMode);
    setNotice("");
    if (["chapter", "random", "exam", "memorize"].includes(nextMode)) {
      if (nextMode === "chapter") {
        setSelectedSection("");
        setSelectedCategory("全部分類");
      } else if (nextMode === "memorize") {
        setSelectedSection("全部題目");
        setSelectedCategory("全部分類");
        setOrder("sequence");
      } else if (!selectedSection) {
        setSelectedSection("全部題目");
      }
      setScreen("setup");
      return;
    }
    const candidates = candidateQuestions(nextMode);
    if (!candidates.length) {
      setNotice(nextMode === "favorite" ? "目前還沒有收藏題目，作答時點一下星號即可收藏。" : "目前沒有符合條件的題目，先練習幾回再來看看。" );
      return;
    }
    beginSession(nextMode, candidates);
  }

  function beginSession(nextMode = mode, supplied?: Question[]) {
    let pool = supplied ?? questions.filter((q) => {
      const sectionMatch = selectedSection === "全部題目" || q.section === selectedSection;
      const categoryMatch = selectedCategory === "全部分類" || q.category === selectedCategory;
      return sectionMatch && categoryMatch;
    });
    if (!pool.length) return;
    const arranged = nextMode === "memorize"
      ? [...pool].sort((a, b) => a.number - b.number)
      : order === "random" || nextMode !== "chapter"
        ? shuffled(pool)
        : [...pool].sort((a, b) => a.number - b.number);
    const limit = nextMode === "exam" ? 50 : nextMode === "memorize" || nextMode === "chapter" ? arranged.length : Math.min(questionCount, arranged.length);
    setActiveQuestions(arranged.slice(0, limit));
    setCurrentIndex(0);
    setSelectedAnswer(null);
    setExamAnswers({});
    setSessionCorrect(0);
    setSessionWrong(0);
    setTimeLeft(30 * 60);
    setScreen(nextMode === "memorize" ? "memorize" : "quiz");
  }

  function resumeChapter() {
    if (!chapterSession) return;
    const byId = new Map(questions.map((question) => [question.id, question]));
    const restored = chapterSession.questionIds.map((id) => byId.get(id)).filter((question): question is Question => Boolean(question));
    if (!restored.length) {
      discardChapterSession();
      return;
    }
    setMode("chapter");
    setActiveQuestions(restored);
    setCurrentIndex(Math.min(chapterSession.currentIndex, restored.length - 1));
    setSelectedAnswer(chapterSession.selectedAnswer);
    setSessionCorrect(chapterSession.correct);
    setSessionWrong(chapterSession.wrong);
    setSelectedSection(chapterSession.section);
    setSelectedCategory(chapterSession.category);
    setOrder(chapterSession.order);
    setScreen("quiz");
  }

  function discardChapterSession() {
    localStorage.removeItem("driver-quiz-chapter-session");
    setChapterSession(null);
    setSelectedSection("");
    setSelectedCategory("全部分類");
  }

  const finishExam = useCallback(() => {
    let correct = 0;
    let wrong = 0;
    const nextStats = { ...progress.stats };
    activeQuestions.forEach((question) => {
      const chosen = examAnswers[question.id];
      if (!chosen) return;
      const isCorrect = chosen === question.answer;
      if (isCorrect) correct += 1; else wrong += 1;
      const old = nextStats[question.id] ?? { attempts: 0, correct: 0, wrong: 0 };
      nextStats[question.id] = {
        attempts: old.attempts + 1,
        correct: old.correct + (isCorrect ? 1 : 0),
        wrong: old.wrong + (isCorrect ? 0 : 1),
      };
    });
    setProgress((old) => ({ ...old, stats: nextStats }));
    setSessionCorrect(correct);
    setSessionWrong(wrong);
    setScreen("result");
  }, [activeQuestions, examAnswers, progress.stats]);

  useEffect(() => {
    if (screen !== "quiz" || mode !== "exam") return;
    if (timeLeft <= 0) { finishExam(); return; }
    const timer = window.setInterval(() => setTimeLeft((value) => value - 1), 1000);
    return () => window.clearInterval(timer);
  }, [screen, mode, timeLeft, finishExam]);

  function answerQuestion(choice: number) {
    const question = activeQuestions[currentIndex];
    if (!question) return;
    if (mode === "exam") {
      setExamAnswers((old) => ({ ...old, [question.id]: choice }));
      return;
    }
    if (selectedAnswer !== null) return;
    setSelectedAnswer(choice);
    const isCorrect = choice === question.answer;
    setSessionCorrect((value) => value + (isCorrect ? 1 : 0));
    setSessionWrong((value) => value + (isCorrect ? 0 : 1));
    setProgress((old) => {
      const previous = old.stats[question.id] ?? { attempts: 0, correct: 0, wrong: 0 };
      return {
        ...old,
        stats: {
          ...old.stats,
          [question.id]: {
            attempts: previous.attempts + 1,
            correct: previous.correct + (isCorrect ? 1 : 0),
            wrong: previous.wrong + (isCorrect ? 0 : 1),
          },
        },
      };
    });
  }

  function nextQuestion() {
    if (currentIndex >= activeQuestions.length - 1) {
      if (mode === "chapter") {
        localStorage.removeItem("driver-quiz-chapter-session");
        setChapterSession(null);
      }
      setScreen("result");
      return;
    }
    setCurrentIndex((value) => value + 1);
    setSelectedAnswer(null);
  }

  function toggleFavorite(id: string) {
    setProgress((old) => ({
      ...old,
      favorites: old.favorites.includes(id) ? old.favorites.filter((item) => item !== id) : [...old.favorites, id],
    }));
  }

  function goHome() {
    setScreen("home");
    setNotice("");
  }

  const currentQuestion = activeQuestions[currentIndex];
  const favorite = currentQuestion ? progress.favorites.includes(currentQuestion.id) : false;
  const minutes = String(Math.floor(timeLeft / 60)).padStart(2, "0");
  const seconds = String(timeLeft % 60).padStart(2, "0");
  const selectedPoolSize = questions.filter((question) => {
    const sectionMatch = selectedSection === "全部題目" || question.section === selectedSection;
    const categoryMatch = selectedCategory === "全部分類" || question.category === selectedCategory;
    return selectedSection && sectionMatch && categoryMatch;
  }).length;

  if (loading) {
    return <main className="loading-screen"><div className="road-loader"/><p>正在整理 1,100 題官方題庫…</p></main>;
  }

  return (
    <div className="app-shell" style={{ "--font-scale": fontScale } as React.CSSProperties}>
      <header className="topbar">
        <button className="brand" onClick={goHome} aria-label="回首頁">
          <span className="brand-mark">路</span>
          <span><strong>汽車駕照線上刷題</strong><small>115.06.09 題庫・共 1,100 題</small></span>
        </button>
        <button className="theme-toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="切換顯示模式">
          <span>{theme === "light" ? "☾" : "☀"}</span><em>{theme === "light" ? "暗黑" : "白天"}</em>
        </button>
      </header>

      {screen === "home" && (
        <main className="page home-page">
          <section className="hero">
            <div><span className="eyebrow">汽車駕照筆試準備</span><h1>把每一次答錯，<br/>變成上路前的安全直覺。</h1><p>完整收錄 1,090 題筆試題與 10 題危險感知題，所有圖片題皆保留官方圖示。</p></div>
            <div className="hero-sign" aria-hidden="true"><span>1100</span><small>完整題庫</small></div>
          </section>

          {notice && <div className="notice" role="status">{notice}</div>}

          <section className="panel modes-panel">
            <div className="section-heading"><div><span>開始練習</span><h2>選擇刷題模式</h2></div><p>進度與錯題會自動保存在這台裝置</p></div>
            <div className="mode-grid">
              {(Object.keys(MODE_COPY) as Mode[]).map((item) => {
                const counts: Partial<Record<Mode, number>> = { favorite: totals.favorites, wrong: totals.wrong, hard: totals.hard, fragile: totals.fragile };
                return <button key={item} className="mode-card" onClick={() => chooseMode(item)}>
                  <span className="mode-icon">{MODE_COPY[item].icon}</span>
                  <span className="mode-text"><strong>{MODE_COPY[item].title}</strong><small>{MODE_COPY[item].description}</small></span>
                  {counts[item] !== undefined && <span className="count-pill">{counts[item]}</span>}
                  <span className="arrow">→</span>
                </button>;
              })}
            </div>
          </section>

          <section className="utility-grid">
            <div className="panel font-panel"><div><span className="section-kicker">閱讀設定</span><h2>字體大小</h2></div><div className="font-actions"><button onClick={() => setFontScale((v) => Math.max(.9, +(v - .1).toFixed(1)))}>A−</button><span>{Math.round(fontScale * 100)}%</span><button onClick={() => setFontScale((v) => Math.min(1.3, +(v + .1).toFixed(1)))}>A＋</button><button onClick={() => setFontScale(1)}>重設</button></div></div>
            <div className="panel quick-panel"><div><span className="section-kicker">今日建議</span><h2>先完成 20 題暖身</h2></div><button onClick={() => { setQuestionCount(20); chooseMode("smart"); }}>智慧出題 <span>→</span></button></div>
          </section>

          <section className="panel stats-panel">
            <div className="section-heading"><div><span>學習足跡</span><h2>累計練習統計</h2></div></div>
            <div className="stats-grid">
              {[ [countLabel(totals.practiced), "已練題數 / 1,100"], [countLabel(totals.attempts), "作答次數"], [`${totals.accuracy}%`, "整體正確率"], [totals.favorites, "收藏題數"], [totals.wrong, "待複習錯題"] ].map(([value, label], index) => <div className={index === 4 ? "stat danger" : "stat"} key={String(label)}><strong>{value}</strong><span>{label}</span></div>)}
            </div>
          </section>
        </main>
      )}

      {screen === "setup" && (
        <main className="page narrow-page">
          <button className="back-button" onClick={goHome}>← 返回模式選擇</button>
          <section className="panel setup-panel">
            <div className="setup-title"><span className="mode-icon large">{MODE_COPY[mode].icon}</span><div><span className="section-kicker">練習設定</span><h1>{MODE_COPY[mode].title}</h1><p>{MODE_COPY[mode].description}</p></div></div>
            {mode === "chapter" && chapterSession && <div className="resume-card">
              <div className="resume-icon">↻</div>
              <div className="resume-copy"><span>上次章節進度</span><strong>{chapterSession.section}・{chapterSession.category}</strong><small>已進行到第 {chapterSession.currentIndex + 1} / {chapterSession.questionIds.length} 題，作答紀錄已自動保存</small></div>
              <button className="primary-button compact" onClick={resumeChapter}>繼續作答 <span>→</span></button>
              <button className="discard-button" onClick={discardChapterSession}>清除進度</button>
            </div>}
            <div className="form-grid">
              <label><span>{mode === "memorize" ? "選擇章節" : "題目範圍"}</span><select value={selectedSection} onChange={(event) => { setSelectedSection(event.target.value); setSelectedCategory("全部分類"); }}>{mode === "chapter" && <option value="" disabled>請先選擇題目範圍</option>}{sections.map((item) => <option key={item}>{item}</option>)}</select></label>
              {(mode !== "chapter" || selectedSection) && <label className="revealed-field"><span>分類</span><select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>}
              {!(["memorize", "exam", "chapter"] as Mode[]).includes(mode) && <label><span>題數</span><select value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))}>{[10,20,30,50,100].map((item) => <option key={item} value={item}>{item} 題</option>)}</select></label>}
              {mode === "chapter" && <label><span>出題方式</span><select value={order} onChange={(event) => setOrder(event.target.value as "sequence" | "random")}><option value="sequence">依題號順序</option><option value="random">隨機出題</option></select></label>}
            </div>
            {mode === "chapter" && selectedSection && <div className="range-summary"><span>本次將練習</span><strong>{selectedPoolSize} 題</strong><small>不限制題數，離開後可從目前位置繼續</small></div>}
            {mode === "memorize" && <div className="range-summary"><span>背誦範圍</span><strong>{selectedPoolSize} 題</strong><small>全部題目依題號順序排列，不會隨機打亂</small></div>}
            {mode === "exam" && <div className="exam-note"><strong>模擬考規則</strong><span>50 題・限時 30 分鐘・交卷後統一公布答案</span></div>}
            <button className="primary-button" disabled={mode === "chapter" && !selectedSection} onClick={() => beginSession()}>{mode === "memorize" ? "開始背誦" : mode === "exam" ? "開始模擬考" : mode === "chapter" ? "開始完整章節" : "開始練習"}<span>→</span></button>
          </section>
        </main>
      )}

      {screen === "quiz" && currentQuestion && (
        <main className="page quiz-page">
          <div className="quiz-toolbar"><button className="back-button" onClick={goHome}>← {mode === "chapter" ? "儲存並離開" : "結束練習"}</button><div className="quiz-meta"><span>{MODE_COPY[mode].title}</span>{mode === "chapter" && <strong className="autosave-status">✓ 已自動儲存</strong>}{mode === "exam" && <strong className="timer">{minutes}:{seconds}</strong>}</div></div>
          <div className="progress-track"><span style={{ width: `${((currentIndex + 1) / activeQuestions.length) * 100}%` }}/></div>
          <section className="panel question-card">
            <div className="question-topline"><div><span className="question-number">第 {currentIndex + 1} / {activeQuestions.length} 題</span><span className="category-tag">{currentQuestion.category}</span><span className="source-tag">{currentQuestion.id}</span></div><button className={favorite ? "favorite-button active" : "favorite-button"} onClick={() => toggleFavorite(currentQuestion.id)} aria-label="收藏題目">{favorite ? "★" : "☆"}</button></div>
            {currentQuestion.images.length > 0 && !(currentQuestion.images.length === 3 && currentQuestion.options.every((option) => option.replace(/[。\s]/g, "") === "")) && <div className={`question-images images-${currentQuestion.images.length}`}>{currentQuestion.images.map((src, index) => <figure key={src}><img src={assetUrl(src)} alt={`題目圖示 ${index + 1}`}/>{currentQuestion.images.length > 1 && <figcaption>圖 {index + 1}</figcaption>}</figure>)}</div>}
            <h1 className={currentQuestion.prompt ? "question-prompt" : "question-prompt image-only"}>{currentQuestion.prompt || "這個交通標誌代表什麼意思？"}</h1>
            <div className="options-list">
              {currentQuestion.options.map((option, index) => {
                const choice = index + 1;
                const chosen = mode === "exam" ? examAnswers[currentQuestion.id] === choice : selectedAnswer === choice;
                const revealed = mode !== "exam" && selectedAnswer !== null;
                const correct = revealed && currentQuestion.answer === choice;
                const wrong = revealed && chosen && currentQuestion.answer !== choice;
                return <button key={choice} className={`option ${chosen ? "chosen" : ""} ${correct ? "correct" : ""} ${wrong ? "wrong" : ""}`} onClick={() => answerQuestion(choice)}>
                  <span className="option-letter">{choice}</span>
                  {currentQuestion.images.length === 3 && currentQuestion.options.every((item) => item.replace(/[。\s]/g, "") === "") && <img src={assetUrl(currentQuestion.images[index])} alt={`選項 ${choice}`}/>}
                  <span className="option-copy">{option.replace(/[。\s]/g, "") ? option : `圖 ${choice}`}</span>
                  {correct && <span className="result-icon">✓</span>}{wrong && <span className="result-icon">×</span>}
                </button>;
              })}
            </div>
            {mode !== "exam" && selectedAnswer !== null && <div className={selectedAnswer === currentQuestion.answer ? "answer-feedback correct" : "answer-feedback wrong"}><strong>{selectedAnswer === currentQuestion.answer ? "答對了！" : "再記一次"}</strong><span>正確答案是選項 {currentQuestion.answer}</span></div>}
            <div className="question-footer"><span>已答對 {sessionCorrect} 題・答錯 {sessionWrong} 題</span>{mode === "exam" ? <div className="exam-actions"><button disabled={currentIndex === 0} onClick={() => setCurrentIndex((v) => v - 1)}>上一題</button>{currentIndex === activeQuestions.length - 1 ? <button className="primary-button compact" onClick={finishExam}>交卷</button> : <button className="primary-button compact" onClick={() => setCurrentIndex((v) => v + 1)}>下一題</button>}</div> : <button className="primary-button compact" disabled={selectedAnswer === null} onClick={nextQuestion}>{currentIndex === activeQuestions.length - 1 ? "查看結果" : "下一題"}<span>→</span></button>}</div>
          </section>
        </main>
      )}

      {screen === "memorize" && (
        <main className="page memorize-page">
          <div className="quiz-toolbar"><button className="back-button" onClick={goHome}>← 結束背誦</button><div className="quiz-meta"><span>{activeQuestions.length} 題</span></div></div>
          <section className="memorize-header"><span className="section-kicker">快速複習</span><h1>一頁式背誦</h1><p>每一題都會完整列出 3 個選項，正確答案以綠色標示。</p></section>
          <div className="memorize-list">{activeQuestions.map((question, qIndex) => {
            const hasImageOptions = question.images.length === 3 && question.options.every((item) => item.replace(/[。\s]/g, "") === "");
            return <article className="panel memory-card" key={question.id}>
              <div className="memory-number"><span>{qIndex + 1}</span><small>{question.id}</small></div>
              <div className="memory-body">
                {question.images.length > 0 && !hasImageOptions && <div className="memory-images">{question.images.map((src) => <img key={src} src={assetUrl(src)} alt="題目圖示"/>)}</div>}
                <h2>{question.prompt || "請辨識圖中的交通標誌"}</h2>
                <div className="memory-options-heading"><strong>全部選項</strong><span>共 3 個</span></div>
                <div className="memory-options">{question.options.map((option, index) => {
                  const choice = index + 1;
                  const correct = choice === question.answer;
                  return <div className={`memory-option ${correct ? "correct" : ""}`} key={choice}>
                    <span className="memory-option-letter">{choice}</span>
                    {hasImageOptions && <img src={assetUrl(question.images[index])} alt={`選項 ${choice}`}/>}
                    <span className="memory-option-copy">{option.replace(/[。\s]/g, "") ? option : `圖 ${choice}`}</span>
                    {correct && <strong className="memory-correct-mark">✓ 正確答案</strong>}
                  </div>;
                })}</div>
              </div>
              <button className={progress.favorites.includes(question.id) ? "favorite-button active" : "favorite-button"} onClick={() => toggleFavorite(question.id)}>{progress.favorites.includes(question.id) ? "★" : "☆"}</button>
            </article>;
          })}</div>
        </main>
      )}

      {screen === "result" && (
        <main className="page narrow-page result-page">
          <section className="panel result-card"><div className="result-badge">完成</div><span className="section-kicker">本次練習結果</span><h1>{sessionCorrect + sessionWrong ? Math.round((sessionCorrect / (sessionCorrect + sessionWrong)) * 100) : 0}<small>分</small></h1><p>{sessionCorrect >= sessionWrong ? "很穩！把錯的題目再複習一次，記憶會更牢。" : "每次答錯都是進步的線索，錯題已經替你保存。"}</p><div className="result-stats"><div><strong>{sessionCorrect}</strong><span>答對</span></div><div><strong>{sessionWrong}</strong><span>答錯</span></div><div><strong>{sessionCorrect + sessionWrong}</strong><span>已作答</span></div></div><div className="result-actions"><button className="secondary-button" onClick={goHome}>回到首頁</button><button className="primary-button" onClick={() => beginSession(mode)}>再練一次 <span>→</span></button></div></section>
        </main>
      )}

      <footer><span>題庫依據提供之 115 年汽車筆試公告資料整理</span><span>練習紀錄僅儲存在目前裝置</span></footer>
    </div>
  );
}
