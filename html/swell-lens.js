/**
 * AnimateBox.dev — Swell Lens (HTML/JS)
 * https://animatebox.dev
 *
 * A virtual lens sweeps each line: letters swell from their baseline,
 * neighbours push aside, and glyphs ahead fade in at the lens centre.
 * Built with GSAP + SplitText.
 *
 * © AnimateBox.dev — free / licensed use per product terms.
 */

/* Classic script — expects window.gsap + SplitText (file:// safe). */
const gsap = globalThis.gsap;
const SplitText = globalThis.SplitText;
if (!gsap) {
  throw new Error(
    "createSwellLens: window.gsap missing — load ../vendor/gsap/dist/gsap.min.js first",
  );
}
if (!SplitText) {
  throw new Error(
    "createSwellLens: window.SplitText missing — load ../vendor/gsap/dist/SplitText.min.js after gsap.min.js",
  );
}
gsap.registerPlugin(SplitText);

const DEFAULTS = {
  /** Seconds the lens takes per letter of the line */
  letter: 0.04,
  /** Seconds between the starts of two lines */
  stagger: 0.45,
  /** Magnification at the centre of the lens */
  magnify: 1.9,
  /** How quickly magnification falls off around the centre, in em */
  radius: 1.6,
  /** How far before the first letter the lens starts, in radii */
  before: 1.5,
  /** How far past the last letter the lens stops, in radii */
  after: 1,
  /** Letters ahead start fading in this far from the centre, in radii */
  front: 1.2,
  /** Fade completes this much closer to the centre, in radii */
  fadeIn: 0.7,
  /** Letters behind the centre lose the lens highlight within this many letters */
  accent: 2,
  /** Seconds for the lens to shrink away at the end of a line */
  shrink: 0.3,
  /** Auto-play on create (honors reduced motion → show) */
  autoplay: true,
  /** Replay when the root is clicked */
  replayOnClick: true,
  /** Theme tokens applied as CSS variables */
  color: null,
  lensColor: null,
};

/** Error function (Abramowitz and Stegun 7.1.26) — close enough for letter push. */
const erf = (x) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const tail =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
    t;
  return Math.sign(x) * (1 - tail * Math.exp(-x * x));
};

/** Half √π — push accumulates room taken by magnified letters. */
const HALF_ROOT_PI = Math.sqrt(Math.PI) / 2;

/** Smoothstep ease for 0→1. */
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Whether a drawn value has moved enough to redraw.
 * Reaching 0 or 1 always counts.
 * @param {number} from
 * @param {number} to
 * @param {number} tolerance
 */
const hasMoved = (from, to, tolerance) =>
  from !== to &&
  (Math.abs(from - to) >= tolerance || to === 0 || to === 1);

/**
 * @param {HTMLElement} root
 * @param {typeof DEFAULTS} opts
 */
function applyTheme(root, opts) {
  if (opts.color) root.style.setProperty("--ab-sl-color", opts.color);
  if (opts.lensColor) root.style.setProperty("--ab-sl-lens", opts.lensColor);
}

/**
 * One line of text, split into characters, with its own lens.
 */
class Line {
  /**
   * @param {HTMLElement} el
   * @param {typeof DEFAULTS} opts
   */
  constructor(el, opts) {
    this.el = el;
    this.opts = opts;
    /** @type {number[]} */
    this.centres = [];
    this.advance = 0;
    this.radius = 0;
    this.lens = { position: 0, magnify: 1 };
    /** @type {Array<{x:number,scale:number,opacity:number,accent:number}|undefined>} */
    this.drawn = [];
    this.isRunning = false;

    this.split = SplitText.create(el, {
      type: "words, chars",
      wordsClass: "ab-swell-lens__word",
      charsClass: "ab-swell-lens__char",
    });
    this.chars = this.split.chars;
    el.classList.add("is-ready");
  }

  /** Measures where every character sits at normal size and place. */
  measure() {
    this.chars.forEach((char) => {
      char.style.transform = "";
    });
    this.drawn = [];

    const em = parseFloat(getComputedStyle(this.el).fontSize);
    const lineLeft = this.el.getBoundingClientRect().left;
    const rects = this.chars.map((char) => char.getBoundingClientRect());
    let offset = 0;

    this.centres = rects.map((rect, i) => {
      const previous = rects[i - 1];
      // Wrapped rows continue along the next line with a space gap
      if (previous && rect.top > previous.top + rect.height / 2) {
        offset += previous.right - rect.left + 0.25 * em;
      }
      return rect.left + rect.width / 2 - lineLeft + offset;
    });

    if (!this.centres.length) {
      this.advance = em || 1;
      this.radius = this.opts.radius * em;
      return;
    }

    const span = this.centres[this.centres.length - 1] - this.centres[0];
    this.advance = span / Math.max(1, this.el.textContent.length - 1);
    this.radius = this.opts.radius * em;
  }

  /** Where the lens starts and stops, and the seconds it takes. */
  getPath() {
    if (!this.centres.length) {
      return { from: 0, to: 0, duration: 0 };
    }
    const from = this.centres[0] - this.opts.before * this.radius;
    const to =
      this.centres[this.centres.length - 1] + this.opts.after * this.radius;
    return {
      from,
      to,
      duration: (this.opts.letter * (to - from)) / this.advance,
    };
  }

  /** Draws every letter for the current lens position and magnification. */
  render() {
    const { position, magnify } = this.lens;
    const grow = magnify - 1;
    const push = grow * this.radius * HALF_ROOT_PI;
    const strength = grow / (this.opts.magnify - 1);
    const accentReach = (this.opts.accent * this.advance) / this.radius;

    this.centres.forEach((centre, i) => {
      const distance = (centre - position) / this.radius;
      const opacity = smooth(
        gsap.utils.clamp(
          0,
          1,
          (this.opts.front - distance) / this.opts.fadeIn,
        ),
      );
      const scale = 1 + grow * Math.exp(-distance * distance);
      const x = push * (1 + erf(distance));
      const accent =
        strength *
        (distance >= 0
          ? 1
          : gsap.utils.clamp(0, 1, 1 + distance / accentReach));
      this.draw(i, { x, scale, opacity, accent });
    });
  }

  /**
   * @param {number} i
   * @param {{x:number,scale:number,opacity:number,accent:number}} values
   */
  draw(i, values) {
    const last = this.drawn[i];
    if (last) {
      if (last.opacity === 0 && values.opacity === 0) return;
      if (
        Math.abs(last.x - values.x) < 0.05 &&
        Math.abs(last.scale - values.scale) < 0.0005 &&
        !hasMoved(last.opacity, values.opacity, 0.005) &&
        !hasMoved(last.accent, values.accent, 0.005)
      ) {
        return;
      }
    }

    const { style } = this.chars[i];
    style.transform = `translateX(${values.x}px) scale(${values.scale})`;
    style.opacity = String(values.opacity);
    style.setProperty("--lens", String(values.accent));
    this.drawn[i] = values;
  }

  /** Every letter at normal size, place, and colour. */
  finish() {
    this.isRunning = false;
    this.drawn = [];
    this.chars.forEach((char) => {
      char.style.transform = "";
      char.style.opacity = "1";
      char.style.removeProperty("--lens");
    });
  }

  /** Back to nothing: no letters, no lens. */
  reset() {
    this.isRunning = false;
    this.drawn = [];
    this.lens.position = 0;
    this.lens.magnify = 1;
    this.chars.forEach((char) => {
      char.style.transform = "";
      char.style.opacity = "";
      char.style.removeProperty("--lens");
    });
  }

  destroy() {
    this.split?.revert();
  }
}

/**
 * @param {HTMLElement | string} target
 * @param {Partial<typeof DEFAULTS>} options
 * @returns {{
 *   play: () => void;
 *   reset: () => void;
 *   show: () => void;
 *   refresh: () => void;
 *   setOptions: (next: object) => void;
 *   destroy: () => void;
 * }}
 */
function createSwellLens(target, options = {}) {
  const root =
    typeof target === "string" ? document.querySelector(target) : target;
  if (!root) throw new Error("createSwellLens: root element not found");

  const opts = { ...DEFAULTS, ...options };
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  root.classList.add("ab-swell-lens");
  root.dataset.animatebox = "swell-lens";
  root.dataset.abBrand = "AnimateBox.dev";
  applyTheme(root, opts);

  const lineEls = [...root.querySelectorAll("[data-line]")];
  if (!lineEls.length) {
    throw new Error("createSwellLens: mark each line with [data-line]");
  }

  const plain = lineEls.map((line) => line.textContent.trim()).join(" ");
  const sr = document.createElement("p");
  sr.className = "ab-swell-lens__sr";
  sr.textContent = plain;
  root.before(sr);
  root.setAttribute("aria-hidden", "true");

  /** @type {Line[]} */
  let lines = lineEls.map((el) => new Line(el, opts));
  /** @type {gsap.core.Timeline | null} */
  let timeline = null;
  let destroyed = false;

  measureBaseline();

  const onResize = () => {
    if (destroyed) return;
    refresh();
  };
  window.addEventListener("resize", onResize);

  const onClick = () => {
    if (destroyed || reducedMotion) return;
    play();
  };
  if (opts.replayOnClick) root.addEventListener("click", onClick);

  /** Finds where the baseline sits in a character via a zero-size probe. */
  function measureBaseline() {
    const char = lines[0]?.chars[0];
    if (!char) return;
    const probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "display: inline-block; width: 0; height: 0; vertical-align: baseline;";
    char.append(probe);
    const baseline =
      probe.getBoundingClientRect().top - char.getBoundingClientRect().top;
    probe.remove();
    root.style.setProperty("--baseline", `${baseline}px`);
  }

  function refresh() {
    lines.forEach((line) => line.measure());
    measureBaseline();
    lines.forEach((line) => {
      if (line.isRunning) line.render();
    });
  }

  function reset() {
    timeline?.kill();
    timeline = null;
    lines.forEach((line) => line.reset());
  }

  function show() {
    timeline?.kill();
    timeline = null;
    lines.forEach((line) => line.finish());
  }

  function play() {
    if (destroyed) return;
    if (reducedMotion) {
      show();
      return;
    }

    reset();
    timeline = gsap.timeline();

    lines.forEach((line, index) => {
      line.measure();
      const { from, to, duration } = line.getPath();
      const start = index * opts.stagger;

      timeline
        .fromTo(
          line.lens,
          { position: from, magnify: opts.magnify },
          {
            position: to,
            duration,
            ease: "sine.inOut",
            onStart: () => {
              line.isRunning = true;
            },
            onUpdate: () => line.render(),
          },
          start,
        )
        .to(
          line.lens,
          {
            magnify: 1,
            duration: opts.shrink,
            ease: "power2.out",
            onUpdate: () => line.render(),
            onComplete: () => line.finish(),
          },
          start + duration,
        );
    });
  }

  function setOptions(next = {}) {
    Object.assign(opts, next);
    applyTheme(root, opts);
    lines.forEach((line) => {
      line.opts = opts;
    });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    timeline?.kill();
    timeline = null;
    window.removeEventListener("resize", onResize);
    root.removeEventListener("click", onClick);
    lines.forEach((line) => line.destroy());
    lines = [];
    sr.remove();
    root.removeAttribute("aria-hidden");
    root.classList.remove("ab-swell-lens");
    delete root.dataset.animatebox;
    delete root.dataset.abBrand;
    root.style.removeProperty("--baseline");
  }

  if (reducedMotion) {
    show();
  } else if (opts.autoplay) {
    const start = () => play();
    if (document.fonts?.ready) document.fonts.ready.then(start);
    else start();
  } else {
    reset();
  }

  return {
    play,
    reset,
    show,
    refresh,
    setOptions,
    destroy,
  };
}

globalThis.createSwellLens = createSwellLens;
