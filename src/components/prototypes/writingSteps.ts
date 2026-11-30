import { helpFor } from "./writingHelp";
import { writingHelpPopover } from "./writingHelpPopover";
import {
  examples,
  forms,
  mysteryArc,
  storyFrameworks,
  type Kind,
  type SummaryParts,
} from "./writingExamples";
import type { Step } from "./walkthrough";
import {
  animatePress,
  scrollCue,
  centerChoice,
  aimPointer,
  animateOutlineBrackets,
  animateArrangement,
  measureOutlineBrackets,
  animateDictation,
  revealWriting,
  preparePanelChange,
  pendingRevision,
  moveTermLabel,
  revealTarget,
  revealInViewport,
} from "./writingMotion";

type Question =
  | "kind"
  | "lens"
  | "premise"
  | "fact"
  | "viewpoint"
  | "form"
  | "craft"
  | "narration"
  | "elements";
type Leaf = `${number}/${string}`;
type SummaryKey = `summary/${number}`;
type VersionKey =
  "outline" | SummaryKey | `scene/${number}` | `wording/${number}`;
type SavedVersions = { choices: readonly number[]; index: number };
type Scroll =
  | {
      zone: "answers" | "question" | "margin" | "essay";
      direction: "left" | "right" | "up" | "down";
    }
  | { zone: "versions"; branch: VersionKey; direction: "left" | "right" }
  | { zone: "versions"; branch: SummaryKey; direction: "up" | "down" }
  | { zone: "arrangements"; act: number; direction: "left" | "right" };
type BranchState = "undrafted" | "open" | "closed";
type State = {
  kind?: Kind;
  fact?: 0 | 1;
  outline: BranchState;
  // The premise's own children: the lines a character fact is read from.
  premiseLines: BranchState;
  // The editor's next suggestion shows only when the writer is about to follow it.
  suggestNext?: boolean;
  scenes: [BranchState, BranchState, BranchState];
  splitAct?: number;
  readingPosition?: "opening" | "ending";
  selected: number;
  versions: Partial<Record<VersionKey, SavedVersions>>;
  question: Question;
  leaves: Leaf[];
  details: Partial<Record<Leaf, "closed" | "open">>;
  // A question remembers the answer the writer was inspecting.
  inspected: Partial<Record<Question, string>>;
  visible: boolean;
};
const whole = 0;
const initial = (): State => ({
  outline: "undrafted",
  premiseLines: "undrafted",
  scenes: ["undrafted", "undrafted", "undrafted"],
  selected: whole,
  versions: {},
  question: "kind",
  leaves: [],
  details: {},
  inspected: {},
  visible: false,
});
const example = (s: State) => examples[s.kind ?? "story"];
function activeChoice(s: State, key: VersionKey) {
  const saved = s.versions[key];
  return saved?.choices[saved.index];
}
// The premise written before any genre is the outline's first saved version.
const genericVersion = -1;
function genreChoice(s: State) {
  const choice = activeChoice(s, "outline");
  return choice === genericVersion ? undefined : choice;
}
const version = (s: State) => example(s).versions[genreChoice(s) ?? 0];
function savedVersions(s: State, key: VersionKey): SavedVersions | undefined {
  const saved = s.versions[key];
  if (saved || !key.startsWith("summary/")) return saved;
  const act = Number(key.slice("summary/".length));
  const summaries = version(s).passages[Math.log2(act)].summaryVersions;
  return summaries && { choices: summaries.map((_, i) => i), index: 0 };
}
// The fact lives in the prose: the premise expands until one line reads as it.
function factBeats(s: State) {
  if (s.fact === undefined || s.outline === "open") return undefined;
  return version(s).factBeats?.[example(s).factDecision.answers[s.fact]];
}
// Labels never overlap: while the premise's lines are open, its genre waits a level up.
const premiseLinesOpen = (s: State) =>
  Boolean(factBeats(s)) && s.premiseLines === "open";
const genericPremise = {
  story:
    "a village postbox is about to close. the woman collecting its last letter finds her own name on the envelope.",
  essay: "when does owning two keys actually give you a backup?",
  ad: "a little tag gives lost keys a way home.",
};
function leafAct(leaf: Leaf) {
  return Number(leaf.split("/")[0]);
}
function topSelectedAct(s: State) {
  if (!s.selected && !s.leaves.length) return 0;
  return s.scenes.findIndex((_, i) => {
    const bit = 1 << i;
    return (
      Boolean(s.selected & bit) || s.leaves.some(leaf => leafAct(leaf) === bit)
    );
  });
}
function label(s: State, q: Question) {
  return {
    kind: "document type",
    lens: example(s).lens,
    premise: "emotional arc",
    fact: s.kind === "story" ? "character archetype" : example(s).fact,
    viewpoint: "point of view",
    form: "rhetorical form",
    craft: "story",
    narration: "narration",
    elements: "story elements",
  }[q];
}
// Each list supplies the group's answers and its children's horizontal order.
const questionGroups = new Map<Question, readonly Question[]>([
  ["kind", ["craft"]],
  ["craft", ["narration", "elements"]],
  ["narration", ["viewpoint", "form"]],
  ["elements", ["lens", "premise", "fact"]],
]);
function parentOf(q: Question) {
  for (const [parent, children] of questionGroups)
    if (children.includes(q)) return parent;
}
function questionNeighbors(
  s: State
): Partial<Record<Scroll["direction"], Question>> {
  if (s.kind !== "story") return {};
  const parent = parentOf(s.question);
  const siblings = (parent && questionGroups.get(parent)) ?? [];
  const index = siblings.indexOf(s.question);
  const children = questionGroups.get(s.question);
  return {
    up: parent,
    down:
      children?.find(q => label(s, q) === s.inspected[s.question]) ??
      children?.[0],
    left: siblings[index - 1],
    right: siblings[index + 1],
  };
}
function scope(s: State, explicitMask?: number) {
  const mask = explicitMask ?? s.selected;
  if (s.leaves.length && explicitMask === undefined) {
    const passages = version(s).passages;
    const names = s.leaves.map(leaf => {
      const [bit, unit] = leaf.split("/");
      return `${passages[Math.log2(Number(bit))].label}, ${unit === "lead" ? "opening sentence" : "sentence " + (Number(unit) + 1)}`;
    });
    passages.forEach((p, i) => {
      if (mask & (1 << i)) names.push(p.label);
    });
    return names.join(" and ");
  }
  if (!mask) return "document";
  return version(s)
    .passages.filter((_, i) => mask & (1 << i))
    .map(p => p.label)
    .join(" + ");
}
function recommendation(s: State): [Question, number] {
  if (!s.kind) return ["kind", whole];
  if (genreChoice(s) == null) return ["lens", whole];
  if (s.outline === "undrafted") return ["premise", whole];
  if (s.fact === undefined) return ["fact", whole];
  const index = s.scenes.findIndex(
    (scene, i) => scene === "undrafted" && !(s.selected & (1 << i))
  );
  return index < 0 ? ["form", whole] : ["viewpoint", 1 << index];
}
// Each slide inherits only from the preceding authored slide.
type Beat = {
  section?: string;
  features?: string[];
  action?: string;
  spokenSelection?: string;
  saveVersion?: { branch: VersionKey; choice: number };
  scroll?: Scroll;
  inspect?: string;
  explainArc?: boolean;
  changes?: Partial<State>;
  generated?: string;
  rewriteFrom?: string;
  enter?: string;
  exit?: string;
  note: string;
};
const tour: Beat[] = [
  {
    section: "basics",
    features: ["start with blank page"],
    note: "the writer opens a blank page with no plot in mind.",
  },
  {
    features: ["highest leverage question (HLQ)"],
    enter: ".blank-sheet",
    changes: { visible: true },
    note: "the writer picks “story” to get a premise to react to.",
  },
  {
    features: ["generation + next HLQ"],
    action: "kind/story",
    exit: ".blank-sheet",
    generated: ".premise-row",
    changes: { kind: "story", question: "lens" },
    note: "the writer scrolls through the genres and chooses “ghost story” to try a supernatural premise.",
  },
  {
    features: ["regeneration + next HLQ"],
    action: "lens/1",
    generated: ".premise-row",
    saveVersion: { branch: "outline", choice: 1 },
    enter: '[data-versions="outline"]',
    changes: { question: "premise" },
    note: "the writer checks what an emotional arc is, then looks up “rise, fall, rise” to see how it might read.",
  },
  {
    features: ["Q&A tooltips w/ definitions + examples"],
    explainArc: true,
    note: "the writer leaves the arc undecided and uses the microphone to ask about nell first.",
  },
  {
    features: ["tune question by voice given selection"],
    action: "redirect",
    changes: { question: "fact" },
    note: "the writer chooses “skeptic” for nell. instead of tagging her name, the editor will write her doubt into the story.",
  },
  {
    features: ["read a character fact from the text"],
    action: "fact/0",
    generated: ".premise-beat",
    exit: ".premise-text, .premise-row .document-labels",
    changes: { fact: 0, premiseLines: "open", question: "premise" },
    note: "the premise opens into three bullets. only the middle one describes nell, and the editor reads “skeptic” from it. “ghost story” labels the premise, one level up. the writer zooms out by folding the bullets back into the premise.",
  },
  {
    features: ["zoom out by collapsing"],
    action: "hide/premise",
    exit: ".premise-beats",
    enter: ".premise-text, .premise-row .document-labels",
    changes: { premiseLines: "closed" },
    note: "back at the premise, its “ghost story” label returns. the writer opens that dropdown and chooses “mystery” to try the same premise in another genre.",
  },
  {
    features: ["change genre from the draft"],
    action: "genre/lens/0",
    generated: ".premise-row",
    saveVersion: { branch: "outline", choice: 0 },
    enter: '[data-versions="outline"]',
    note: "the writer chooses “rise, fall, rise” to expand the mystery version into three acts.",
  },
  {
    features: ["generate an outline from an arc"],
    action: `arc/${mysteryArc}`,
    generated: ".beat",
    exit: ".premise-text, .premise-row .document-labels",
    changes: {
      outline: "open",
      scenes: ["closed", "undrafted", "closed"],
      question: "viewpoint",
    },
    note: "the writer scrolls across the possible narrators to see whose perspective could carry the story.",
  },
  {
    section: "question scrolling",
    features: ["browse answers without choosing"],
    scroll: { zone: "answers", direction: "right" },
    inspect: "third-person limited",
    note: "“third-person limited” is in view. the writer scrolls up over the question to see the other decisions about narration.",
  },
  {
    features: ["up: go to a broader question"],
    scroll: { zone: "question", direction: "up" },
    note: "“point of view” marks where the writer came from. they scroll right over the heading, from narration to story elements.",
  },
  {
    features: ["right: move to a sibling question group"],
    scroll: { zone: "question", direction: "right" },
    note: "“emotional arc” is already in focus. the writer scrolls down to revisit the arc they chose for the outline.",
  },
  {
    features: ["down: open a question in that group"],
    scroll: { zone: "question", direction: "down" },
    note: "the arc question reopens at “rise, fall, rise.” to get back to point of view, the writer first scrolls up to story elements.",
  },
  {
    features: ["up: return to the question’s group"],
    scroll: { zone: "question", direction: "up" },
    note: "story elements opens with “emotional arc” in focus. the writer scrolls left over the heading to return to narration.",
  },
  {
    features: ["left: return to the original group"],
    scroll: { zone: "question", direction: "left" },
    note: "narration still has “point of view” in focus. the writer scrolls down to reopen it.",
  },
  {
    features: ["down: restore the original question and answer in view"],
    scroll: { zone: "question", direction: "down" },
    note: "“third-person limited” is back in view. the writer moves to act i and swipes right over its summary to see where the rise begins.",
  },
  {
    section: "editor scrolling",
    features: ["right: regroup for labeling"],
    scroll: { zone: "arrangements", act: 1, direction: "right" },
    changes: { readingPosition: "opening", suggestNext: true },
    note: "the break at “until” separates nell’s expectation from the sound that changes it. the writer swipes left over the same bullet to rejoin the sentence.",
  },
  {
    features: ["left: restore the previous grouping"],
    scroll: { zone: "arrangements", act: 1, direction: "left" },
    note: "one bracket spans act i again. the writer swipes down over the sentence to try its other saved wording.",
  },
  {
    features: ["down: show the next version"],
    scroll: { zone: "versions", branch: "summary/1", direction: "down" },
    note: "version 2/2 opens with the sound of the envelope. the writer swipes up over the same bullet to bring back nell’s original expectation.",
  },
  {
    features: ["up: restore the previous version"],
    scroll: { zone: "versions", branch: "summary/1", direction: "up" },
    note: "act i is back at version 1/2. the writer moves into the gap between the first two acts and scrolls down to read the opening in detail.",
  },
  {
    features: ["down: expand the selected act one level"],
    scroll: { zone: "essay", direction: "down" },
    note: "the bolted slot and the sound of the envelope now have separate bullets. all four lines belong to the selected act. the writer scrolls up in the same gap.",
  },
  {
    features: ["up: fold the selection back to its summary"],
    scroll: { zone: "essay", direction: "up" },
    note: "act i is back to one highlighted sentence. the writer moves left into the margin and scrolls down to read the ending.",
  },
  {
    features: ["down: scroll through the document"],
    scroll: { zone: "margin", direction: "down" },
    changes: { readingPosition: "ending" },
    note: "nell signs her name at the bottom of the page. act i is still selected above the window. the writer scrolls up in the same margin.",
  },
  {
    features: ["up: scroll back to the opening"],
    scroll: { zone: "margin", direction: "up" },
    changes: { readingPosition: "opening" },
    note: "the same opening is still highlighted. the writer follows the editor’s suggestion to work on act ii.",
  },
  {
    features: ["follow the next suggested edit"],
    action: "global",
    changes: {
      selected: 2,
      leaves: [],
      question: "viewpoint",
      suggestNext: false,
      readingPosition: undefined,
    },
    note: "act ii is highlighted. scrolling right in the margin keeps it and adds one nearby sentence about nell’s hope that someone remembered.",
  },
  {
    features: ["extend a selection in the margin"],
    scroll: { zone: "margin", direction: "right" },
    changes: { leaves: ["1/2"], scenes: ["open", "undrafted", "closed"] },
    note: "the writer wants to compare two clues. they use the microphone beneath the draft to describe both passages.",
  },
  {
    features: ["select two clues by voice"],
    action: "select-by-voice",
    spokenSelection: "the bolted slot and the baker moving the tray",
    changes: {
      selected: whole,
      leaves: ["1/0", "4/0"],
      scenes: ["open", "undrafted", "open"],
      question: "form",
    },
    note: "the slot is bolted in act i. the baker reveals the hatch in act iii. with both sentences selected, the writer scrolls up between the acts to fold the upper scene.",
  },
  {
    features: ["track selections inside folded prose"],
    scroll: { zone: "essay", direction: "up" },
    note: "act i’s underlined summary marks the hidden selection. act iii’s sentence is still highlighted. scrolling down in the same gap reopens act i.",
  },
  {
    scroll: { zone: "essay", direction: "down" },
    note: "the same two sentences are highlighted again. the writer opens the “concrete detail” label above “hit the tin floor” to work on that phrase.",
  },
  {
    section: "misc",
    features: ["target a phrase by its label"],
    action: "device/1",
    changes: { question: "form", selected: 1, leaves: [] },
    note: "the highlight narrows to the wording the editor will rewrite. the writer chooses “simile” to change how the falling envelope sounds.",
  },
  {
    features: ["rewrite a phrase in another form"],
    action: "form/2",
    inspect: "simile",
    generated: ".annotated-form[data-editing]",
    saveVersion: { branch: "wording/1", choice: 2 },
    enter: '[data-versions="wording/1"]',
    note: "the envelope now lands “like a knuckle tapping tin.” the writer uses act ii’s sparkle to fill in the visit to the bakery.",
  },
  {
    action: "expand/2",
    generated: '.beat[data-act="2"] .scene-prose',
    exit: '.beat[data-act="2"] .act-body > .beat-text',
    changes: { scenes: ["open", "open", "open"], selected: 2, leaves: [] },
    inspect: "concrete detail",
    note: "act ii takes three bullets to get nell from the thumbprint to the empty bakery. the writer chooses “metaphor” to try another telling.",
  },
  {
    action: "form/1",
    inspect: "metaphor",
    saveVersion: { branch: "scene/2", choice: 1 },
    generated: '.beat[data-act="2"] .scene-prose',
    enter: '[data-versions="scene/2"]',
    note: "the thumbprint becomes a signpost. this telling takes two bullets. the writer scrolls left over act ii’s 2/2 marker to bring back the first telling.",
  },
  {
    scroll: { zone: "versions", branch: "scene/2", direction: "left" },
    inspect: "concrete detail",
    exit: '.beat[data-act="2"] .scene-prose, [data-versions="scene/2"]',
    enter: '.beat[data-act="2"] .scene-prose, [data-versions="scene/2"]',
    note: "act ii is back at 1/2. all three original bullets are here, and act i still has the simile the writer chose.",
  },
];
export const writingSlideCount = tour.length;
export const writingFeatureIndex: {
  section: string;
  first: number;
  last: number;
  features: { feature: string; slide: number }[];
}[] = [];
for (const [index, beat] of tour.entries()) {
  const slide = index + 1;
  if (beat.section)
    writingFeatureIndex.push({
      section: beat.section,
      first: slide,
      last: slide,
      features: [],
    });
  const section = writingFeatureIndex.at(-1)!;
  section.last = slide;
  for (const feature of beat.features ?? []) {
    section.features.push({ feature, slide });
  }
}

type Choice = [string, string?];
const alternatives = (...names: string[]): Choice[] =>
  names.map(name => [name]);
function lensChoices(s: State): Choice[] {
  const e = example(s);
  return [
    ...alternatives(
      ...(s.kind === "story"
        ? ["adventure", "romance", "fantasy", "thriller"]
        : s.kind === "ad"
          ? ["testimonial", "before and after", "demonstration"]
          : ["comparison", "argument", "chronology"])
    ),
    ...e.versions.map((v, i): Choice => [v.label, `lens/${i}`]),
    ...(s.kind === "story" ? alternatives("historical fiction", "comedy") : []),
  ];
}
function options(s: State): [string, Choice[]] {
  const e = example(s);
  switch (s.question) {
    case "craft":
    case "narration":
    case "elements":
      return [
        {
          craft: "which story decision?",
          narration: "which narration decision?",
          elements: "which story element?",
        }[s.question],
        alternatives(...questionGroups.get(s.question)!.map(q => label(s, q))),
      ];
    case "kind":
      return [
        "what are you making?",
        [
          ...(Object.keys(examples) as Kind[]).map((k): Choice => [
            k,
            `kind/${k}`,
          ]),
          ...alternatives("poem", "speech", "script", "letter"),
        ],
      ];
    case "lens":
      return [`which ${e.lens}?`, lensChoices(s)];
    case "premise": {
      const { question, answers } = version(s).premiseDecision;
      return [
        question,
        s.kind === "story"
          ? answers.map((answer): Choice => [answer, `arc/${answer}`])
          : alternatives(...answers),
      ];
    }
    case "fact":
      return [
        e.factDecision.question,
        e.factDecision.answers.map((answer, i): Choice =>
          i < e.leads.length ? [answer, `fact/${i}`] : [answer]
        ),
      ];
    case "viewpoint":
      return [
        "which point of view?",
        alternatives(...storyFrameworks.viewpoint.answers),
      ];
    case "form":
      return [
        "which rhetorical form?",
        [
          ...forms.map((x, i): Choice => [x, `form/${i}`]),
          ...alternatives(
            "personification",
            "understatement",
            "repetition",
            "hyperbole"
          ),
        ],
      ];
  }
}
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  content?: string
) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (content) node.textContent = content;
  return node;
}
function button(text: string, action?: string) {
  const b = el("button", undefined, text);
  b.type = "button";
  b.disabled = true;
  if (action) b.dataset.write = action;
  return b;
}

// Follow document order through already-open branches. A closed branch has saved children.
function essayScroll(s: State, direction: Scroll["direction"]): Partial<State> {
  const index = topSelectedAct(s);
  if (index < 0) return {};
  const bit = 1 << index;
  const first = s.leaves.find(leaf => leafAct(leaf) === bit);
  const opening: Leaf =
    bit === 1 && s.fact !== undefined ? "1/lead" : `${bit}/0`;
  if (s.scenes[index] === "open") {
    let leaf: Leaf = first ? `${bit}/${first.split("/")[1]}` : opening;
    let parent: Leaf | undefined;
    while (s.details[leaf] === "open") {
      parent = leaf;
      leaf = `${leaf}/detail`;
    }
    if (direction === "down" && version(s).leafDetails?.[leaf])
      return { details: { ...s.details, [leaf]: "open" } };
    if (direction === "up" && parent)
      return { details: { ...s.details, [parent]: "closed" } };
  }
  const scenes: State["scenes"] = [...s.scenes];
  scenes[index] = direction === "down" ? "open" : "closed";
  return { scenes };
}
function branchControl(
  subject: string,
  state: BranchState,
  id: string,
  s: State,
  versionKey?: VersionKey
) {
  const generating = state === "undrafted";
  const action = generating
    ? id === "outline"
      ? "outline"
      : `expand/${id}`
    : `${state === "open" ? "hide" : "show"}/${id}`;
  const control = button("", action);
  control.className = "draft-disclosure";
  control.dataset.branch = id;
  const verb = generating ? "draft" : state === "open" ? "hide" : "show";
  const name = `${verb} ${subject}`;
  control.setAttribute("aria-label", name);
  if (generating) {
    control.classList.add("generate-branch");
  } else {
    control.setAttribute("aria-expanded", String(state === "open"));
  }
  const versions = versionKey && savedVersions(s, versionKey);
  if (versions && versionKey && versions.choices.length > 1) {
    const current = versions.index + 1;
    const total = versions.choices.length;
    const count = el("span", "version-count", `${current}/${total}`);
    count.dataset.versions = versionKey;
    count.setAttribute("aria-hidden", "true");
    control.append(count);
    control.setAttribute(
      "aria-label",
      `${name}, version ${current} of ${total}`
    );
  }
  const marker = el("span", "branch-marker");
  marker.append(control);
  return marker;
}

function ink(text: string) {
  return el("span", "draft-words", text);
}
function sentenceLeaf(
  s: State,
  key: Leaf,
  content: HTMLElement,
  versionKey?: VersionKey
) {
  const row = el("div", "prose-leaf");
  row.setAttribute("role", "listitem");
  row.dataset.leaf = key;
  row.toggleAttribute("data-selected", s.leaves.includes(key));
  const detail = version(s).leafDetails?.[key];
  const state = s.details[key] ?? "undrafted";
  row.append(branchControl("detail", state, key, s, versionKey));
  if (state === "closed" && s.leaves.some(leaf => leaf.startsWith(key + "/")))
    row.dataset.containsSelection = "";
  if (detail && state === "open") {
    const children = el("div", "leaf-detail");
    children.setAttribute("role", "list");
    children.dataset.childOf = key;
    children.append(sentenceLeaf(s, `${key}/detail`, ink(detail)));
    row.append(children);
  } else row.append(content);
  return row;
}
// Both the bracket and its label take their position from the annotated text.
function sentenceAnnotation(copy: HTMLElement, label: HTMLElement) {
  const row = el("div", "sentence-annotation");
  label.classList.add("sentence-label");
  row.append(copy, label);
  return row;
}
function arrangedSummary(
  parts: SummaryParts,
  split: boolean,
  control: HTMLElement,
  actLabel: HTMLElement
) {
  const body = el("div", "act-body arrangement-body");
  const spans = split
    ? parts
    : [{ text: parts.map(part => part.text).join(" "), label: "" }];
  for (const [i, part] of spans.entries()) {
    const line = el("div", "beat-text");
    if (i === 0) line.append(control);
    const copy = el("span", "arrangement-copy");
    const words = part.text.split(" ");
    for (const [j, word] of words.entries()) {
      if (j) copy.append(ink(" "));
      const token = ink(word);
      token.classList.add("arrangement-word");
      if (i === spans.length - 1 && j === words.length - 1) {
        const end = el("span", "arrangement-ending");
        const index = el("sup", "arrangement-index", split ? "2/2" : "1/2");
        index.title = `arrangement ${split ? 2 : 1} of 2`;
        index.setAttribute("aria-label", index.title);
        end.append(token, index);
        copy.append(end);
      } else copy.append(token);
    }
    line.append(copy);
    const label = split
      ? el("span", "arrangement-label", part.label)
      : actLabel;
    body.append(sentenceAnnotation(line, label));
  }
  return body;
}
function annotatePhrase(text: string, phrase: string, label: HTMLElement) {
  const offset = text.indexOf(phrase);
  if (offset < 0) {
    return sentenceAnnotation(ink(text), label);
  }
  const copy = el("span", "annotated-text");
  const term = el("span", "term-annotation");
  label.classList.add("term-label");
  term.append(ink(phrase), label);
  copy.append(
    ink(text.slice(0, offset)),
    term,
    ink(text.slice(offset + phrase.length))
  );
  return copy;
}

type HelpTrigger = ReturnType<typeof writingHelpPopover>["trigger"];
function withHelp(
  control: HTMLElement,
  icon: HTMLButtonElement,
  className: string
) {
  const wrap = el("span", className);
  if (className === "question-line")
    icon.setAttribute("aria-label", "explain this question");
  wrap.append(control, icon);
  return wrap;
}
function taxonomyTrigger(
  name: string,
  action: "genres" | "archetypes" | `act/${number}`
) {
  const trigger = button(name, action);
  trigger.className = "taxonomy-trigger";
  trigger.disabled = false;
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  return trigger;
}
function openTaxonomyMenu(trigger: HTMLElement, s: State, help: HelpTrigger) {
  const menu = el("span", "genre-menu");
  menu.setAttribute("role", "menu");
  const e = example(s);
  const isGenre = trigger.dataset.write === "genres";
  const isAct = trigger.dataset.write?.startsWith("act/");
  menu.setAttribute(
    "aria-label",
    isAct ? "emotional direction" : isGenre ? e.lens : e.fact
  );
  const choices = isGenre
    ? lensChoices(s)
    : isAct
      ? alternatives("rise", "fall")
      : alternatives(...e.factDecision.answers);
  const selected = trigger.dataset.value ?? trigger.textContent;
  for (const [name, action] of choices) {
    const item = button(
      name,
      isGenre && action ? `genre/${action}` : undefined
    );
    item.setAttribute("role", "menuitemradio");
    item.setAttribute("aria-checked", String(name === selected));
    menu.append(withHelp(item, help(name, helpFor(name)), "choice-item"));
  }
  trigger.setAttribute("aria-expanded", "true");
  const tree = trigger.closest<HTMLElement>(".draft-tree")!;
  const origin = tree.getBoundingClientRect();
  const anchor = trigger.parentElement!.getBoundingClientRect();
  // Sharing the story's grid cell lets the whole draft grow to the menu's bottom.
  tree.append(menu);
  const page = trigger.closest(".draft-page")!.getBoundingClientRect();
  const width = menu.getBoundingClientRect().width;
  const preferredLeft = isGenre || isAct ? anchor.right - width : anchor.left;
  const left = Math.max(
    page.left + 4,
    Math.min(preferredLeft, page.right - width - 4)
  );
  menu.style.marginInlineStart = left - origin.left + "px";
  menu.style.marginBlockStart = anchor.bottom - origin.top + 5 + "px";
  revealInViewport(menu);
  return menu;
}
function renderDraft(root: HTMLElement, s: State) {
  const work = root.querySelector<HTMLElement>(".writing-workbench")!;
  work.inert = !s.visible;
  const page = work.querySelector<HTMLElement>(".draft-page")!;
  const editingForm = s.question === "form" && !s.leaves.length;
  page.toggleAttribute("data-scroll-window", !!s.readingPosition);
  page.style.removeProperty("--expanded-act-height");
  page.toggleAttribute(
    "data-selected",
    s.selected === whole && !s.leaves.length
  );
  page.setAttribute("role", "region");
  page.setAttribute(
    "aria-label",
    `document, ${scope(s)}${editingForm ? " wording" : ""} selected`
  );
  page.replaceChildren();
  if (!s.kind) {
    page.append(el("span", "blank-sheet"));
    return;
  }
  const e = example(s),
    v = version(s);
  const tree = el("div", "draft-tree");
  const labels = el("span", "document-labels");
  const taxonomy = el("span", "document-type");
  const typeLabel = genreChoice(s) == null ? s.kind : v.label;
  const trigger = taxonomyTrigger(typeLabel, "genres");
  // Keep the bracket anchored as the genre changes width.
  taxonomy.style.setProperty(
    "--genre-chars",
    String(Math.max(s.kind.length, ...e.versions.map(v => v.label.length)))
  );
  taxonomy.append(trigger);
  labels.append(taxonomy);
  const sentence = genreChoice(s) == null ? genericPremise[s.kind] : v.premise;
  const premise = el("div", "premise-row");
  const storyBody = el("div", "story-body");
  const outlineControl = branchControl(
    "outline",
    s.outline,
    "outline",
    s,
    "outline"
  );
  const beats = factBeats(s);
  const linesOpen = premiseLinesOpen(s);
  if (s.outline === "open") storyBody.append(outlineControl);
  else if (beats && linesOpen) {
    storyBody.append(branchControl("premise", "open", "premise", s, "outline"));
    const list = el("ol", "beat-list premise-beats");
    const answer = e.factDecision.answers[s.fact!];
    beats.forEach((line, i) => {
      const item = el("li", "beat premise-beat");
      const branch = el("div", "beat-branch");
      const body = el("div", "act-body");
      const words = el("div", "beat-text");
      // Each line is a bullet of its own, with room to grow children.
      words.append(
        branchControl("line", "undrafted", `premise/${i}`, s),
        ink(line)
      );
      body.append(words);
      // Only the line that describes the character carries the fact's bracket.
      if (i === 1) {
        const scope = el("span", "beat-label");
        const anchor = el("span", "act-menu-anchor");
        const fact = taxonomyTrigger(answer, "archetypes");
        fact.setAttribute(
          "aria-label",
          `${e.factSubject}’s ${e.fact} · ${answer}, read from this line`
        );
        anchor.append(fact);
        scope.append(anchor);
        branch.append(sentenceAnnotation(body, scope));
      } else {
        const row = el("div", "sentence-annotation");
        row.append(body);
        branch.append(row);
      }
      item.append(branch);
      list.append(item);
    });
    storyBody.append(list);
  } else {
    const summary = el("div", "premise-text");
    // Folded lines keep a chevron; otherwise the premise can grow an outline.
    summary.append(
      beats
        ? branchControl("premise", "closed", "premise", s, "outline")
        : outlineControl,
      ink(sentence)
    );
    storyBody.append(summary);
  }
  // Labels never overlap: once the premise opens into children, they carry
  // their own labels and the premise's genre waits until it is folded again.
  premise.append(
    linesOpen || s.outline === "open"
      ? storyBody
      : sentenceAnnotation(storyBody, labels)
  );
  tree.append(premise);
  page.append(tree);

  if (s.outline === "open") {
    const list = el("ol", "beat-list");
    v.passages.forEach((p, i) => {
      const bit = 1 << i;
      const sceneKey: VersionKey = `scene/${bit}`;
      const wordingKey: VersionKey = `wording/${bit}`;
      const sceneState = s.scenes[i];
      const expanded = sceneState === "open";
      const summaryKey: SummaryKey = `summary/${bit}`;
      const summaryParts =
        !expanded && p.summaryVersions?.[activeChoice(s, summaryKey) ?? 0];
      const item = el("li", "beat");
      item.dataset.act = String(bit);
      if (i > 0) {
        const gap = el("span", "bullet-gap");
        gap.setAttribute("aria-hidden", "true");
        item.append(gap);
      }
      item.toggleAttribute(
        "data-selected",
        !editingForm && Boolean(s.selected & bit)
      );
      const branch = el("div", "beat-branch");
      const subject = s.kind === "story" ? "scene" : "passage";
      const hiddenSelection =
        sceneState === "closed" && s.leaves.some(leaf => leafAct(leaf) === bit);
      const control = branchControl(
        hiddenSelection ? subject + " with selected text" : subject,
        sceneState,
        String(bit),
        s,
        summaryParts ? summaryKey : sceneKey
      );
      const actBody = el("div", "act-body");
      const actLabel = el("span", "beat-label");
      if (p.direction) {
        const anchor = el("span", "act-menu-anchor");
        const trigger = taxonomyTrigger(p.label, `act/${i}`);
        trigger.dataset.value = p.direction;
        anchor.append(trigger);
        actLabel.append(anchor);
      } else actLabel.textContent = p.label;
      if (summaryParts) {
        const summary = arrangedSummary(
          summaryParts,
          s.splitAct === bit,
          control,
          actLabel
        );
        summary.toggleAttribute("data-contains-selection", hiddenSelection);
        branch.append(summary);
      } else {
        branch.append(sentenceAnnotation(actBody, actLabel));
      }
      if (expanded) {
        actBody.append(control);
        const scene = el("div", "scene-prose beat-text");
        scene.setAttribute("role", "list");
        if (i === 0 && s.fact !== undefined) {
          const lead = el("div", "passage-lead");
          lead.append(sentenceLeaf(s, `${bit}/lead`, ink(e.leads[s.fact])));
          scene.append(lead);
        }
        const annotated = el("div", "annotated-form");

        const index =
          activeChoice(s, p.formPhrases ? wordingKey : sceneKey) ?? 0;
        const form = forms[index];
        const device = button(form, `device/${bit}`);
        device.setAttribute("aria-label", `${p.label} · ${form}, change form`);
        const text = el("div");
        const phrase = p.formPhrases?.[index];
        const sentences =
          p.lines[index].match(/[^.!?]+[.!?]+[”’"]*|[^.!?]+$/gu) ?? [];
        sentences.forEach((sentence, n) => {
          const copy = sentence.trimStart();
          text.append(
            sentenceLeaf(
              s,
              `${bit}/${n}`,
              phrase && copy.includes(phrase)
                ? annotatePhrase(copy, phrase, device)
                : ink(copy),
              phrase && copy.includes(phrase) ? wordingKey : undefined
            )
          );
        });
        annotated.append(phrase ? text : sentenceAnnotation(text, device));
        if (editingForm && s.selected & bit) {
          annotated.dataset.editing = "";
          const selection =
            annotated.querySelector<HTMLElement>(".term-annotation") ??
            annotated;
          selection.dataset.selected = "";
        }
        scene.append(annotated);
        actBody.append(scene);
      } else if (!summaryParts) {
        const words = el("div", "beat-text");
        words.append(control, ink(p.summary));
        words.toggleAttribute("data-contains-selection", hiddenSelection);
        actBody.append(words);
      }
      item.append(branch);
      list.append(item);
    });
    storyBody.append(list);
  }
  // The premise carries only its genre. A character fact belongs to a line
  // below it, so it is never pinned to the premise itself.
  if (s.fact !== undefined && !beats && s.outline === "open") {
    // Only act i's lead is written from the fact, so only it carries the label.
    const subject = e.factSubject;
    const mention =
      subject &&
      [
        ...storyBody.querySelectorAll<HTMLElement>(
          ".passage-lead .draft-words"
        ),
      ].find(run => run.textContent.includes(subject));
    if (mention && subject) {
      const name = e.factDecision.answers[s.fact];
      const fact = taxonomyTrigger(name, "archetypes");
      fact.setAttribute("aria-label", `${e.fact} · ${name}`);
      mention.replaceWith(annotatePhrase(mention.textContent, subject, fact));
    }
  }
  if (s.readingPosition && s.scenes[0] === "open") {
    const opening = page.querySelector<HTMLElement>('.beat[data-act="1"]')!;
    page.style.setProperty(
      "--expanded-act-height",
      `${opening.offsetHeight}px`
    );
  }
}
function panelContents(
  root: HTMLElement,
  s: State,
  help: HelpTrigger
): DocumentFragment {
  const panel = document.createDocumentFragment();
  if (!s.visible) return panel;
  const head = el("div", "decision-head");
  const controls = el("div");
  if (s.suggestNext) {
    const [q, t] = recommendation(s);
    if (q !== s.question || t !== s.selected) {
      const rec = button(
        `next · ${q === "viewpoint" && t ? scope(s, t) : label(s, q)} ↗`,
        "global"
      );
      rec.title = `${scope(s, t)} · ${label(s, q)}`;
      controls.append(rec);
    }
  }
  if (controls.childElementCount) head.append(controls);
  if (head.childElementCount) panel.append(head);
  const directions = {
    left: "previous question",
    right: "next question",
    up: "broader question",
    down: "narrower question",
  };
  for (const [direction, question] of Object.entries(questionNeighbors(s))) {
    if (!question) continue;
    const preview = el("div", `question-preview preview-${direction}`);
    preview.dataset.question = question;
    preview.dataset.direction = direction;
    const [prompt] = options({ ...s, question });
    const arrow = el("span", "preview-arrow");
    arrow.setAttribute("aria-hidden", "true");
    preview.append(
      arrow,
      el(
        "span",
        "sr-only",
        directions[direction as Scroll["direction"]] + ". "
      ),
      el("span", "preview-copy", prompt)
    );
    panel.append(preview);
  }
  const [prompt, choices] = options(s);
  const list = el("div", "choice-list");
  const strip = el("div", "choice-window");
  const explain = (name: string) => help(name, helpFor(name));
  for (const [text, action] of choices) {
    const choice = button("", action);
    choice.dataset.answer = text;
    choice.append(el("span", "choice-label", text));
    list.append(withHelp(choice, explain(text), "choice-item"));
  }
  const scrollbar = el("input", "choice-scrollbar");
  scrollbar.type = "range";
  scrollbar.min = "0";
  scrollbar.max = "100";
  scrollbar.step = "any";
  scrollbar.value = "0";
  scrollbar.hidden = true;
  scrollbar.setAttribute("aria-label", "scroll through answers");
  strip.append(list, scrollbar);
  const heading = withHelp(
    el("h4", undefined, prompt),
    explain(prompt),
    "question-line"
  );
  heading.dataset.question = s.question;
  panel.append(heading, strip);
  list.setAttribute("aria-label", `Answers to “${prompt}”`);
  const template = root.querySelector<HTMLTemplateElement>(
    "template[data-dictation]"
  )!;
  panel.append(template.content.cloneNode(true));
  return panel;
}
export function writingSteps(root: HTMLElement): Step[] {
  const work = root.querySelector<HTMLElement>(".writing-workbench")!;
  const narration = root.querySelector<HTMLElement>(".writing-narration p")!;
  const page = work.querySelector<HTMLElement>(".draft-page")!;
  const dock = work.querySelector<HTMLElement>(".decision-dock")!;
  const help = writingHelpPopover(root);
  const scene = root.querySelector<HTMLElement>(".writing-scene")!;
  const parts = (selector?: string) =>
    selector ? [...page.querySelectorAll<HTMLElement>(selector)] : [];
  let state = initial();
  let current = 0;
  let displayed = state;
  const footer = work.querySelector<HTMLElement>(".selection-dictation")!;
  let menuEvents: AbortController | undefined;
  function closeMenu() {
    menuEvents?.abort();
    page.querySelector(".genre-menu")?.remove();
    page
      .querySelector('.taxonomy-trigger[aria-expanded="true"]')
      ?.setAttribute("aria-expanded", "false");
  }
  page.onclick = event => {
    const trigger =
      event.target instanceof Element &&
      event.target.closest<HTMLElement>(".taxonomy-trigger");
    if (!trigger || work.closest('[aria-busy="true"]')) return;
    const wasOpen = trigger.getAttribute("aria-expanded") === "true";
    closeMenu();
    if (wasOpen) return;
    const menu = openTaxonomyMenu(trigger, displayed, help.trigger);
    menuEvents = new AbortController();
    const { signal } = menuEvents;
    document.addEventListener(
      "pointerdown",
      e => {
        if (
          e.target instanceof Node &&
          !menu.contains(e.target) &&
          !trigger.contains(e.target) &&
          !scene.querySelector(".writing-help-card")?.contains(e.target)
        )
          closeMenu();
      },
      { signal }
    );
    document.addEventListener(
      "keydown",
      e => {
        if (e.key === "Escape" && !scene.querySelector(":popover-open")) {
          closeMenu();
          trigger.focus({ preventScroll: true });
        }
      },
      { signal }
    );
  };
  return tour.map((beat, i) => {
    const previous = state;
    const slide = { ...state, ...beat.changes };
    if (beat.saveVersion) {
      const { branch, choice } = beat.saveVersion;
      // Each branch already has its original prose when the writer tries
      // another: the genre-less premise, or a wording or scene's choice 0.
      const originals =
        previous.versions[branch]?.choices ??
        (branch === "outline" ? [genericVersion] : [0]);
      const choices = [...originals, choice];
      slide.versions = {
        ...slide.versions,
        [branch]: { choices, index: choices.length - 1 },
      };
    }
    if (beat.scroll?.zone === "versions") {
      const { branch, direction } = beat.scroll;
      const saved = savedVersions(previous, branch)!;
      const index =
        saved.index + (direction === "left" || direction === "up" ? -1 : 1);
      if (index < 0 || index >= saved.choices.length)
        throw new Error(`no saved version ${direction} of ${branch}`);
      slide.versions = { ...slide.versions, [branch]: { ...saved, index } };
    }
    if (beat.scroll?.zone === "question") {
      const target = questionNeighbors(previous)[beat.scroll.direction];
      if (!target)
        throw new Error(
          `no question ${beat.scroll.direction} of ${previous.question}`
        );
      slide.question = target;
    }
    if (slide.kind === "story" && slide.question !== previous.question) {
      const parent = parentOf(slide.question);
      if (parent)
        slide.inspected = {
          ...slide.inspected,
          [parent]: label(slide, slide.question),
        };
    }
    if (beat.action) {
      const genreMenu = beat.action.startsWith("genre/");
      const question = genreMenu ? "lens" : previous.question;
      const action = genreMenu
        ? beat.action.slice("genre/".length)
        : beat.action;
      const answer = options({ ...previous, question })[1].find(
        ([, id]) => id === action
      );
      if (answer)
        slide.inspected = { ...slide.inspected, [question]: answer[0] };
    }
    if (beat.inspect)
      slide.inspected = { ...slide.inspected, [slide.question]: beat.inspect };
    if (beat.scroll?.zone === "essay")
      Object.assign(slide, essayScroll(previous, beat.scroll.direction));
    if (beat.scroll?.zone === "arrangements") {
      slide.selected = beat.scroll.act;
      slide.splitAct =
        beat.scroll.direction === "right" ? beat.scroll.act : undefined;
    }
    state = slide;
    const movingSelection =
      previous.selected !== slide.selected ||
      previous.leaves !== slide.leaves ||
      (previous.question === "form") !== (slide.question === "form");
    let direction = 0;
    return {
      title: "",
      description: "",
      target: null,
      result: null,
      prepare(animate) {
        for (const slot of dock.querySelectorAll<HTMLElement>(
          "[data-question-moving]"
        )) {
          for (const motion of slot.getAnimations({ subtree: true }))
            if (motion.id === "question-scroll") motion.cancel();
          delete slot.dataset.questionMoving;
        }
        const pointer = work.querySelector<HTMLElement>(".writing-pointer")!;
        pointer.hidden = true;
        pointer.style.removeProperty("translate");
        page.style.removeProperty("block-size");
        delete pointer.dataset.scroll;
        help.close();
        closeMenu();
        dock
          .querySelector("[data-help-hover]")
          ?.removeAttribute("data-help-hover");
        direction = animate ? Math.sign(i - current) : 0;
        current = i;
      },
      async run({ tween }) {
        const gesture = direction > 0 ? beat.scroll : undefined;
        const transition = direction < 0 ? tour[i + 1] : beat;
        const swap = transition?.scroll;
        const summarySwipe =
          swap?.zone === "versions" &&
          (swap.direction === "down" || swap.direction === "up")
            ? swap
            : undefined;
        const summaryLine =
          summarySwipe &&
          `.beat[data-act="${summarySwipe.branch.slice("summary/".length)}"] .arrangement-body .beat-text`;
        const arrangement =
          direction !== 0 && transition?.scroll?.zone === "arrangements"
            ? `.beat[data-act="${transition.scroll.act}"] .arrangement-body`
            : undefined;
        const fold = direction !== 0 && swap?.zone === "essay";
        const activeAct = topSelectedAct(slide);
        const foldedBody = `.beat[data-act="${1 << activeAct}"] .act-body`;
        if (gesture) {
          const targets = {
            versions: summaryLine
              ? `${summaryLine} .arrangement-copy`
              : gesture.zone === "versions"
                ? `[data-versions="${gesture.branch}"]`
                : "",
            answers: ".choice-list",
            arrangements: `${arrangement} .arrangement-copy`,
            question: ".question-line h4",
            margin: ".selection-margin",
            essay: ".bullet-gap",
          };
          const target = work.querySelector<HTMLElement>(
            targets[gesture.zone]
          )!;
          if (
            gesture.zone === "arrangements" &&
            page.hasAttribute("data-selected")
          ) {
            const beats = parts(".beat");
            const others = beats.filter(
              row => row.dataset.act !== String(gesture.act)
            );
            beats.forEach(row => row.setAttribute("data-selected", ""));
            page.removeAttribute("data-selected");
            await tween(240, p => {
              for (const row of others)
                row.style.setProperty(
                  "--selection-amount",
                  `${(1 - p) * 100}%`
                );
            });
          }
          await scrollCue(work, target, gesture.direction, tween);
          if (gesture.zone === "answers" && beat.inspect)
            await centerChoice(dock, beat.inspect, tween);
        }
        if (fold) {
          const body = page.querySelector<HTMLElement>(foldedBody);
          if (body)
            await tween(240, p => {
              body.style.opacity = String(1 - p);
            });
        }
        if (direction > 0 && beat.action?.startsWith("genre/")) {
          const trigger = page.querySelector<HTMLElement>(
            '[data-write="genres"]'
          )!;
          await animatePress(work, trigger, tween);
          const menu = openTaxonomyMenu(trigger, previous, help.trigger);
          menu.style.opacity = "0";
          await tween(260, p => {
            menu.style.opacity = String(p);
          });
          await tween(800, () => {});
        }
        const hit =
          direction > 0 && beat.action
            ? work.querySelector<HTMLElement>(`[data-write="${beat.action}"]`)
            : null;
        if (hit) await animatePress(work, hit, tween);
        const dictating =
          direction > 0 && beat.spokenSelection
            ? "selection"
            : direction > 0 && beat.action === "redirect"
              ? "question"
              : undefined;
        if (dictating === "selection") {
          footer.querySelector(".dictated-words")!.textContent =
            "“" + beat.spokenSelection + "”";
        }
        await animateDictation(scene, dictating, tween);
        // Let the spoken request register before crossfading to the new question.
        if (dictating) await tween(1000, () => {});
        const changing =
          direction > 0 ? parts(beat.rewriteFrom ?? beat.generated) : [];
        let revision: Awaited<ReturnType<typeof pendingRevision>> | undefined;
        const undo = direction < 0 ? tour[i + 1] : undefined;
        const scrollingQuestions =
          direction !== 0 && (undo ?? beat).scroll?.zone === "question";
        const panel = preparePanelChange(
          dock,
          panelContents(root, slide, help.trigger),
          direction !== 0,
          slide.inspected[slide.question],
          scrollingQuestions
        );
        const selectionGesture = (undo ?? beat).scroll;
        const near =
          selectionGesture?.zone === "margin" &&
          ["left", "right"].includes(selectionGesture.direction);
        const addedLeaves = near
          ? parts("[data-leaf][data-selected]").filter(
              el => !slide.leaves.includes(el.dataset.leaf as Leaf)
            )
          : [];
        const draftFloor = !slide.visible || !slide.kind ? 0 : 0.52;
        // The saved wording slides past the same bracket on the way out and back.
        const versionTravel =
          (summarySwipe?.direction === "down" ? 1 : -1) * direction;
        const oldLine =
          summaryLine && page.querySelector<HTMLElement>(summaryLine);
        const leaveVersion = (p: number) => {
          if (!oldLine) return;
          oldLine.style.opacity = String(1 - p);
          oldLine.style.translate = `0 ${-6 * versionTravel * p}px`;
        };
        const outgoingLabels = arrangement
          ? parts(`${arrangement} :is(.sentence-label, .arrangement-index)`)
          : [];
        if (direction < 0) {
          // Returning to a known revision needs no simulated generation wait.
          const fromDraft = Number(getComputedStyle(page).opacity);
          const fromNote = Number(getComputedStyle(narration).opacity);
          const term =
            undo?.enter === ".term-annotation"
              ? page.querySelector<HTMLElement>(undo.enter)
              : null;
          const space = Number(
            term?.style.getPropertyValue("--term-space") || 1
          );
          const ink = Number(
            term?.style.getPropertyValue("--annotation-opacity") || 1
          );
          await tween(term || scrollingQuestions ? 480 : 200, p => {
            leaveVersion(p);
            for (const label of outgoingLabels)
              label.style.opacity = String(1 - p);
            if (term) {
              const ease = p * p * (3 - 2 * p);
              term.style.setProperty(
                "--term-space",
                String(space * (1 - ease))
              );
              term.style.setProperty(
                "--annotation-opacity",
                String(ink * Math.max(0, 1 - 2 * p))
              );
            }
            if (undo?.generated || !slide.visible)
              page.style.opacity = String(
                fromDraft + (draftFloor - fromDraft) * p
              );
            for (const leaf of addedLeaves)
              leaf.style.setProperty("--selection-amount", (1 - p) * 100 + "%");
            panel.paint(p / 2, p / 2);
            narration.style.opacity = String(fromNote * (1 - p));
          });
        } else if (direction > 0) {
          const outgoing = [...parts(beat.exit), ...outgoingLabels];
          if (changing.length)
            revision = await pendingRevision(changing, tween);
          await tween(230, p => {
            leaveVersion(p);
            const opacity = String(1 - p);
            narration.style.opacity = opacity;
            for (const target of outgoing) target.style.opacity = opacity;
            if (movingSelection && !near && !arrangement)
              page.style.setProperty("--selection-amount", `${(1 - p) * 100}%`);
          });
        }
        const pointer = work.querySelector<HTMLElement>(".writing-pointer")!;
        if (!gesture) pointer.hidden = true;
        const termBeforeUndo = undo?.action?.startsWith("genre/")
          ? page.querySelector(".term-label")?.getBoundingClientRect()
          : undefined;
        const brackets =
          direction !== 0 &&
          (displayed.outline === "open" ||
            slide.outline === "open" ||
            premiseLinesOpen(displayed) ||
            premiseLinesOpen(slide))
            ? measureOutlineBrackets(page)
            : undefined;
        const movingRows =
          fold ||
          Boolean(arrangement) ||
          (undo ?? beat).scroll?.zone === "versions" ||
          (undo ?? beat).saveVersion?.branch.startsWith("scene/");
        const beforeFold = movingRows
          ? [...page.querySelectorAll<HTMLElement>(".act-body")].map(
              row => row.getBoundingClientRect().top
            )
          : [];
        const gapTop = () =>
          page.querySelector(".bullet-gap")!.getBoundingClientRect().top -
          work.getBoundingClientRect().top;
        const fromGap = gesture?.zone === "essay" ? gapTop() : undefined;
        const fromHeight =
          fold && slide.readingPosition ? page.offsetHeight : undefined;
        const oldWords = arrangement
          ? parts(
              `${arrangement} :is(.arrangement-word, .arrangement-index)`
            ).map(word => word.getBoundingClientRect())
          : [];
        const fromScroll = page.scrollTop;
        // In the margin the paper moves underneath the pointer, with every
        // word, label and selection still mounted.
        const onlyScrolling =
          direction !== 0 &&
          swap?.zone === "margin" &&
          (swap.direction === "up" || swap.direction === "down") &&
          !!displayed.readingPosition;
        if (!onlyScrolling) renderDraft(root, slide);
        const toScroll =
          slide.readingPosition === "ending"
            ? Math.max(0, page.scrollHeight - page.clientHeight)
            : 0;
        const startScroll =
          direction && slide.readingPosition ? fromScroll : toScroll;
        page.scrollTop = startScroll;
        const movePaper = () =>
          startScroll !== toScroll
            ? tween(1050, p => {
                const t = p * p * (3 - 2 * p);
                page.scrollTop = startScroll + (toScroll - startScroll) * t;
              })
            : undefined;
        const enterVersion = () => {
          if (!summaryLine) return;
          const line = page.querySelector<HTMLElement>(summaryLine)!;
          const paint = (p: number) => {
            line.style.opacity = p === 1 ? "" : String(p);
            line.style.translate =
              p === 1 ? "" : `0 ${6 * versionTravel * (1 - p) ** 2}px`;
          };
          paint(0);
          return tween(360, paint);
        };
        const moveWords = () =>
          arrangement && oldWords.length
            ? animateArrangement(
                page.querySelector<HTMLElement>(arrangement)!,
                oldWords,
                tween
              )
            : undefined;
        const rows = beforeFold.length
          ? [...page.querySelectorAll<HTMLElement>(".act-body")]
          : [];
        const offsets = rows.map(
          (row, i) => beforeFold[i] - row.getBoundingClientRect().top
        );
        const foldIn = fold
          ? page.querySelector<HTMLElement>(foldedBody)
          : null;
        if (foldIn) foldIn.style.opacity = "0";
        const gapTravel = fromGap === undefined ? 0 : gapTop() - fromGap;
        const toHeight = page.offsetHeight;
        const moveFolds = () =>
          rows.length
            ? tween(420, p => {
                const remaining = (1 - p) ** 2;
                rows.forEach((row, i) => {
                  // Move each whole scene, including its prose, with its summary.
                  row.style.translate =
                    p === 1 ? "" : `0 ${offsets[i] * remaining}px`;
                });
                if (fromHeight !== undefined && fromHeight !== toHeight)
                  page.style.blockSize =
                    p === 1
                      ? ""
                      : `${toHeight + (fromHeight - toHeight) * remaining}px`;
                if (foldIn)
                  foldIn.style.opacity = p === 1 ? "" : String(1 - remaining);
                if (gapTravel)
                  pointer.style.translate = `0 ${gapTravel * (1 - remaining)}px`;
              })
            : undefined;
        const incomingLeaves = near
          ? parts("[data-leaf][data-selected]").filter(
              el => !previous.leaves.includes(el.dataset.leaf as Leaf)
            )
          : [];
        const moveBrackets = () =>
          brackets && animateOutlineBrackets(page, brackets, tween);
        displayed = slide;
        narration.textContent = beat.note;
        page.style.removeProperty("--selection-amount");
        if (direction <= 0) {
          if (direction < 0) {
            const move = moveTermLabel(
              page.querySelector(".term-label"),
              termBeforeUndo
            );
            move?.(0);
            await Promise.all([
              movePaper(),
              enterVersion(),
              moveWords(),
              moveBrackets(),
              moveFolds(),
              tween(move || scrollingQuestions ? 450 : 270, p => {
                move?.(p * p * (3 - 2 * p));
                if (undo?.generated || !slide.visible)
                  page.style.opacity = String(
                    draftFloor + (1 - draftFloor) * p
                  );
                narration.style.opacity = String(p);
                panel.paint(0.5 + p / 2, 0.5 + p / 2);
              }),
            ]);
          }
          panel.paint(1, 1);
          page.style.removeProperty("opacity");
          work.style.opacity = narration.style.opacity = "1";
        } else {
          work.style.opacity = "1";
          await Promise.all([
            movePaper(),
            enterVersion(),
            moveWords(),
            moveBrackets(),
            moveFolds(),
            revealWriting(
              parts(beat.generated),
              parts(beat.enter),
              tween,
              (question, answers) => {
                narration.style.opacity = String(question);
                panel.paint(question, answers);
                for (const leaf of incomingLeaves)
                  leaf.style.setProperty(
                    "--selection-amount",
                    question * 100 + "%"
                  );
                if (movingSelection && !near && !arrangement)
                  page.style.setProperty(
                    "--selection-amount",
                    `${question * 100}%`
                  );
              },
              panel.duration,
              revision,
              hit?.classList.contains("generate-branch") ? hit : undefined
            ),
          ]);
          page.style.removeProperty("--selection-amount");
        }
        const focus = slide.inspected[slide.question];
        if (focus) await centerChoice(dock, focus);
        else {
          const previouslyInspected = dock.querySelector("[data-inspecting]");
          if (previouslyInspected) {
            previouslyInspected.removeAttribute("data-inspecting");
            dock.querySelector(".choice-list")!.scrollLeft = 0;
          }
        }
        if (gesture) {
          await tween(180, p => {
            pointer.style.opacity = String(1 - p);
          });
          pointer.hidden = true;
          delete pointer.dataset.scroll;
        }
        if (direction <= 0 && !focus) {
          const list = dock.querySelector<HTMLElement>(".choice-list");
          if (list) {
            list.scrollLeft = 0;
            const chosen =
              beat.action &&
              list.querySelector<HTMLElement>(
                `[data-write="${CSS.escape(beat.action)}"]`
              );
            if (chosen)
              await revealTarget(
                chosen.closest<HTMLElement>(".choice-item")!,
                tween
              );
          }
        }
        if (dictating) {
          await tween(320, () => {});
          await animateDictation(scene, undefined, tween);
        }
        if (beat.explainArc) {
          const answer = dock.querySelector<HTMLButtonElement>(
            `[data-write="arc/${mysteryArc}"] + .writing-help`
          )!;
          if (direction > 0) {
            const question = dock.querySelector<HTMLButtonElement>(
              ".question-line > .writing-help"
            )!;
            await aimPointer(work, question, tween);
            help.show(question, true);
            await tween(4500, () => {});
            help.close();
            question.parentElement!.removeAttribute("data-help-hover");
            const pointer = await aimPointer(work, answer, tween, question);
            help.show(answer, true);
            await tween(180, p => {
              pointer.style.opacity = String(1 - p);
            });
            pointer.hidden = true;
            answer.parentElement!.removeAttribute("data-help-hover");
          } else {
            await revealTarget(answer.parentElement!, tween);
            help.show(answer, true);
          }
        }
      },
    };
  });
}
