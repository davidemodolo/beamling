"use client";

import type { AnswerState } from "@beamling/mascot";
import type { BeamlingHandle } from "@beamling/mascot/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Mascot } from "@/components/mascot";
import { Icon } from "@/components/ui/icon";
import { MAX_QUESTION_CHARS } from "@/lib/legal";
import { DEMOS, type Demo } from "./demos";
import { createField } from "./field";

type Field = ReturnType<typeof createField>;

interface Scene {
  demo: Demo;
  stage: AnswerState;
  open: boolean;
  /** Index of the running search. */
  search: number;
  picked: number;
  words: number;
  done: boolean;
  /** The visitor's own question, waiting for them to sign in. */
  own: string | null;
}
const FIRST: Scene = { demo: DEMOS[0], stage: "empty", open: false, search: -1, picked: 0, words: 0, done: false, own: null };

/** The greeting plays once per visit to the site, not on every return to the home. */
let greeted = false;

export function Hero() {
  const hero = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const bulb = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const mascot = useRef<BeamlingHandle>(null);
  const field = useRef<Field | null>(null);
  const run = useRef(0);
  const [scene, setScene] = useState(FIRST);
  const [question, setQuestion] = useState("");
  const [hot, setHot] = useState(0);

  const highlight = useCallback((n: number) => {
    setHot(n);
    field.current?.highlight(n);
  }, []);

  const play = useCallback(async (index: number, typed: boolean) => {
    const id = ++run.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const demo = DEMOS[index];
    const set = (patch: Partial<Scene>) => setScene((value) => ({ ...value, ...patch }));
    /** Resolves to false when another run took over. */
    const wait = async (ms: number) => {
      if (!calm) await new Promise((resolve) => setTimeout(resolve, ms));
      return id === run.current;
    };
    setHot(0);
    setScene({ ...FIRST, demo });
    field.current?.start(index);
    if (typed && !calm) {
      mascot.current?.lookAt(0, 1, demo.question.length * 0.03);
      for (let i = 1; i <= demo.question.length; i++) {
        setQuestion(demo.question.slice(0, i));
        if (!(await wait(26))) return;
      }
    } else setQuestion(demo.question);
    set({ stage: "queued" });
    if (!(await wait(650))) return;
    set({ stage: "searching", open: true });
    for (let i = 0; i < demo.searches.length; i++) {
      set({ search: i });
      field.current?.ripple();
      if (!(await wait(720))) return;
    }
    set({ stage: "reading", search: -1 });
    for (let i = 1; i <= demo.sources.length; i++) {
      set({ picked: i });
      field.current?.pick(i);
      if (!(await wait(850))) return;
    }
    field.current?.settle();
    set({ stage: "writing" });
    const total = demo.answer.split(" ").length;
    for (let i = calm ? total : 1; i <= total; i++) {
      set({ words: i });
      if (!(await wait(42))) return;
    }
    set({ stage: "done", done: true });
    if (calm) return;
    if (await wait(4300)) set({ stage: "empty" });
  }, []);

  useEffect(() => {
    const el = { hero: hero.current!, canvas: canvas.current!, answer: answer.current!, card: card.current!, bulb: bulb.current!, labels: labels.current!, tip: tip.current! };
    field.current = createField(el, { squash: (amount) => mascot.current?.squash(amount), hover: highlight });
    const waving = document.documentElement.classList.contains("site-waving");
    if (!greeted) mascot.current?.greet();
    const timer = window.setTimeout(() => void (run.current || play(0, true)), waving ? 1500 : greeted ? 700 : 2600);
    greeted = true;
    return () => {
      run.current++;
      window.clearTimeout(timer);
      field.current?.destroy();
      field.current = null;
      run.current = 0;
    };
  }, [play, highlight]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = question.trim();
    if (!text) return input.current?.focus();
    const index = DEMOS.findIndex((demo) => demo.question === text);
    if (index >= 0) return void play(index, false);
    run.current++;
    field.current?.clear();
    setHot(0);
    setScene((value) => ({ ...FIRST, demo: value.demo, open: true, own: text }));
  };

  const { demo, own } = scene;
  return (
    <section className="hero" ref={hero}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="hero-labels" ref={labels} aria-hidden="true">
        {demo.sources.map(([domain, title], i) => (
          <div key={`${demo.chip} ${i}`} className={i < scene.picked ? "on" : undefined}>
            <b>{domain}</b>
            <span>{title}</span>
          </div>
        ))}
      </div>
      <div className="hero-tip" ref={tip} aria-hidden="true" />
      <div className="hero-bulb" ref={bulb} aria-hidden="true">
        <Mascot ref={mascot} state={scene.stage} label="" />
      </div>
      <div className="ask">
        <h1>
          Ask. Check. Trust. <span>Beamling.</span>
        </h1>
        <p>Beamling searches the web and writes the answer, with numbered sources you can check.</p>
        <form onSubmit={submit}>
          <Icon name="search" size={24} />
          <div className="ask-text">
            {/* Unseen: the box keeps room for the longest example, and grows with the visitor's own question. */}
            {DEMOS.map((item) => (
              <span key={item.chip} aria-hidden="true">{item.question}</span>
            ))}
            <div>
              <span aria-hidden="true">{`${question} `}</span>
              <textarea
                ref={input}
                rows={1}
                aria-label="Your question"
                autoComplete="off"
                maxLength={MAX_QUESTION_CHARS}
                placeholder="Ask anything"
                value={question}
                onFocus={(event) => scene.done && event.currentTarget.select()}
                onChange={(event) => {
                  run.current++;
                  setQuestion(event.target.value);
                  mascot.current?.lookAt(0, 1, 2);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }}
              />
            </div>
          </div>
          <button className="s-btn s-btn-sm" type="submit">
            Ask
          </button>
        </form>
        <div className="try" role="group" aria-label="Examples">
          <span>Try</span>
          {DEMOS.map((item, i) => (
            <button key={item.chip} type="button" aria-pressed={!own && item === demo} onClick={() => void play(i, true)}>
              {item.chip}
            </button>
          ))}
        </div>
        <div className="answer" ref={answer}>
          {DEMOS.map((item) => (
            <Example key={item.chip} demo={item} />
          ))}
          <article className={`answer-now${scene.open ? " on" : ""}`} ref={card} aria-label="Example answer">
            {own ? (
              <>
                <p>Good question. Sign in and Beamling will search the web for it.</p>
                {/* The question travels in the fragment, which is never sent to the server. */}
                <a className="s-btn s-btn-sm" href={`/search#q=${encodeURIComponent(own)}`}>
                  Sign in to ask
                </a>
              </>
            ) : scene.open ? (
              <>
                <Steps demo={demo} running={scene.search} />
                {scene.words ? (
                  <p onPointerLeave={(event) => event.pointerType !== "touch" && highlight(0)}>
                    <Cited text={demo.answer.split(" ").slice(0, scene.words).join(" ")} hot={hot} onHighlight={highlight} />
                  </p>
                ) : null}
                {scene.done ? (
                  <small>
                    Example · {demo.searches.length} searches · {demo.sources.length} sources
                  </small>
                ) : null}
              </>
            ) : null}
          </article>
        </div>
      </div>
      <p className="legend">Every block is a page on the web.</p>
    </section>
  );
}

/** Unseen: every example is laid out, so the sea below always starts under the longest answer. */
function Example({ demo }: { demo: Demo }) {
  return (
    <div className="answer-size" aria-hidden="true">
      <Steps demo={demo} />
      <p>{demo.answer.split(/(\[\d\])/).map((part, i) => (i % 2 ? <span key={i} className="c">{part[1]}</span> : part))}</p>
      <small>Example</small>
    </div>
  );
}

function Steps({ demo, running }: { demo: Demo; running?: number }) {
  return (
    <div className="steps">
      {demo.searches.map((search, i) => (
        <span key={search} className={i === running ? "go" : undefined}>
          <i>Search: </i>
          {search}
        </span>
      ))}
    </div>
  );
}

/** Text whose [n] marks are buttons that point at the source. */
function Cited({ text, hot, onHighlight }: { text: string; hot: number; onHighlight: (n: number) => void }) {
  return text.split(/(\[\d\])/).map((part, i) => {
    const n = /^\[(\d)\]$/.exec(part)?.[1];
    if (!n) return part;
    return (
      <button
        key={i}
        type="button"
        className={`c${hot === +n ? " hot" : ""}`}
        aria-label={`Source ${n}`}
        onPointerEnter={() => onHighlight(+n)}
        onFocus={() => onHighlight(+n)}
        onBlur={() => onHighlight(0)}
        onClick={() => onHighlight(+n)}
      >
        {n}
      </button>
    );
  });
}
