"use client";

import { useEffect, useRef, useState } from "react";
import {
  SPEECH_LANGUAGES,
  SPEEDS,
  stylesFor,
  translateSpeech,
  type StyleId,
} from "@unseen/engine";
import { LabEngine } from "@/components/lab/engine";
import { PAGES } from "@/components/page/pages";
import { SoundFeel } from "@/components/lab/SoundPanels";
import {
  saveFeel,
  saveSoundProfile,
  useFeel,
  useSoundProfile,
} from "@/components/settings/sound";
import {
  chooseLanguage,
  saveVoiceSettings,
  useVoiceSettings,
} from "@/components/settings/voice";
import { Icon } from "@/components/ui/Icon";
import { named } from "@/components/ui/named";
import { IDLE, RequestStatus } from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";
import { LOWEST_POINT, NATURAL, languageSample, type Sample } from "./samples";
import { useSamples } from "./useSamples";
import { commandsNote, naturalNote } from "./words";
import v from "./voice.module.css";

/** Try, and Stop in the same place from the press until the sample ends. The focus never moves. */
function TryButton({
  action,
  of,
  on,
  inRow = false,
  onTry,
  onStop,
}: {
  action: string;
  of: string;
  on: boolean;
  inRow?: boolean;
  onTry: () => void;
  onStop: () => void;
}) {
  const word = on ? "Stop" : action;
  return (
    <button
      type="button"
      className={inRow ? `btn-link ${v.try}` : `btn btn-secondary ${v.wide}`}
      onClick={on ? onStop : onTry}
      {...named(word, of)}
    >
      {!inRow && <Icon name={on ? "stop" : "sound"} />}
      {word}
    </button>
  );
}

/**
 * The sentence a sample reads. It stands there before the press and is marked while it is read. It is
 * not announced, because the sample itself is what a listener hears.
 */
function Sentence({
  sample,
  before,
  text,
  written,
}: {
  sample: Sample | null;
  before?: string;
  text: string;
  written: string;
}) {
  const read = sample?.phase === "playing";
  return (
    <p className={v.sentence} data-read={read || undefined}>
      {before && <span>{read ? `${sample.reader} reads:` : before} </span>}
      <span lang={read ? sample.written : written} dir="auto">
        {read ? sample.text : text}
      </span>
    </p>
  );
}

const accents = [
  ...new Map(NATURAL.voices.map((x) => [x.accent, x.accentLabel])),
];
const EVERY = { gender: "all", accent: "all" };
const listed = ({ gender, accent }: typeof EVERY) =>
  NATURAL.voices.filter(
    (x) =>
      (gender === "all" || x.gender === gender) &&
      (accent === "all" || x.accent === accent),
  );

/**
 * Voice settings (design plan, "17 Voice settings"): "Choose what speaks, then hear what changes."
 * Narrator first, then one Language for what the app says, natural voices with real filters, Style
 * and Speed, and the Lab's own Sound and feel. Every change applies at once and is kept on this
 * device; samples play only on a press, one at a time, with the same sentence.
 */
export function VoiceClient() {
  const settings = useVoiceSettings();
  const profile = useSoundProfile();
  const { sample, start, stop } = useSamples();
  const [filter, setFilter] = useState(EVERY);
  const firstFilter = useRef<HTMLSelectElement>(null);
  const { style, haptics } = useFeel();
  const [engine, setEngine] = useState<LabEngine | null>(null);
  const polite = useRef<HTMLDivElement>(null);
  const assertive = useRef<HTMLDivElement>(null);

  // The Lab's own sound engine, so Sound and feel here is the same control with the same sounds.
  useEffect(() => {
    const e = new LabEngine(
      { polite: polite.current, assertive: assertive.current },
      false,
    );
    setEngine(e);
    return () => e.dispose();
  }, []);

  const { speechLanguage } = settings;
  const language = SPEECH_LANGUAGES.find((l) => l.id === speechLanguage)!;
  const voices = listed(filter);
  const styles = stylesFor(settings.voice);
  const speedWord = settings.speed === 1 ? "normal" : `${settings.speed} times`;

  const spoken = sample?.at === "language" ? sample : null;
  const natural = spoken ? null : sample;
  const on = (at: string) => sample?.at === at && sample.phase !== "over";
  // A sample never plays without its Stop in reach, so one whose row goes away ends.
  const show = (next: typeof EVERY) => {
    if (voices.some((x) => on(x.id)) && !listed(next).some((x) => on(x.id)))
      stop();
    setFilter(next);
  };
  const tryVoice = (at: string, voice: string) =>
    start((samples) =>
      samples.natural(at, voice, () =>
        fetch("/api/voices/sample", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            voice,
            style: settings.style,
            speed: settings.speed,
          }),
        })
          .then((r) => r.json())
          .catch(() => null),
      ),
    );

  return (
    <main id="main" className={s.main}>
      <div ref={polite} className="sr-only" aria-live="polite" />
      <div ref={assertive} className="sr-only" aria-live="assertive" />
      <h1 className={s.title}>{PAGES.voice.title}</h1>
      <p className={s.lede}>
        Choose who speaks, how fast and in which language. Every change works at
        once and stays on this device. Nothing plays until you press Try.
      </p>

      <section className={s.section} aria-labelledby="narrator-h">
        <h2 id="narrator-h" className={s.h2}>
          Narrator
        </h2>
        <fieldset className={v.choices}>
          <legend className="sr-only">Who speaks</legend>
          <label className={v.choice}>
            <input
              type="radio"
              name="narrator"
              checked={settings.selfVoicing}
              onChange={() => saveVoiceSettings({ selfVoicing: true })}
            />
            <span>
              <strong>Built-in voice</strong>
              <span className={s.muted}>
                Unseen reads pages, positions and replies aloud itself. Turn
                your screen reader off, or it reads them twice.
              </span>
            </span>
          </label>
          <label className={v.choice}>
            <input
              type="radio"
              name="narrator"
              checked={!settings.selfVoicing}
              onChange={() => saveVoiceSettings({ selfVoicing: false })}
            />
            <span>
              <strong>My own screen reader</strong>
              <span className={s.muted}>
                Unseen stays quiet and your screen reader speaks everything. The
                graph sounds still play.
              </span>
            </span>
          </label>
        </fieldset>
        <p className={s.muted}>
          Graph sounds are a separate choice, under How diagrams sound.
        </p>
      </section>

      <section className={s.section} aria-labelledby="language-h">
        <h2 id="language-h" className={s.h2}>
          Language
        </h2>
        <p className={`${s.muted} ${v.note}`}>
          The language Unseen speaks: positions, key points and, where they can
          be checked, the tutor&apos;s answers. Guided tours and lessons are in
          English for now. Titles and labels stay as written.
        </p>
        <fieldset className={v.languages}>
          <legend className="sr-only">Language</legend>
          {SPEECH_LANGUAGES.map((l) => (
            <label key={l.id} className={v.lang}>
              <input
                type="radio"
                name="language"
                checked={speechLanguage === l.id}
                onChange={() => {
                  if (spoken) stop();
                  chooseLanguage(l.id);
                }}
              />
              {l.name}
              {l.id !== "en" && <span lang={l.bcp47}> ({l.native})</span>}
            </label>
          ))}
        </fieldset>
        <div className={s.row}>
          <TryButton
            action="Try the language"
            of={language.name}
            on={on("language")}
            onTry={() =>
              start((samples) =>
                samples.device("language", languageSample(speechLanguage)),
              )
            }
            onStop={stop}
          />
          <Sentence
            sample={spoken}
            text={translateSpeech(LOWEST_POINT, speechLanguage)}
            written={speechLanguage}
          />
        </div>
        <RequestStatus state={spoken?.status ?? IDLE} />
        <p className={v.mic}>
          <Icon name="mic" />
          {commandsNote(speechLanguage)}
        </p>
      </section>

      <section className={s.section} aria-labelledby="voices-h">
        <h2 id="voices-h" className={s.h2}>
          Natural voice
        </h2>
        <p className={`${s.muted} ${v.note}`}>{naturalNote(settings)}</p>
        <label className={v.check}>
          <input
            type="checkbox"
            checked={settings.narrator === "natural"}
            onChange={(e) =>
              saveVoiceSettings({
                narrator: e.target.checked ? "natural" : "system",
              })
            }
          />
          Use a natural voice for tours and answers in English
        </label>
        <p>
          Your current voice:{" "}
          <strong>
            {settings.narrator === "natural"
              ? settings.voice
              : "this device's own voice"}
          </strong>
          {settings.narrator === "natural" &&
            `, style ${settings.style}, speed ${speedWord}`}
          .
        </p>
        <div className={v.filters}>
          <label className={s.field}>
            Gender
            <select
              ref={firstFilter}
              value={filter.gender}
              onChange={(e) => show({ ...filter, gender: e.target.value })}
            >
              <option value="all">Any</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>
          <label className={s.field}>
            Accent
            <select
              value={filter.accent}
              onChange={(e) => show({ ...filter, accent: e.target.value })}
            >
              <option value="all">Any</option>
              {accents.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={v.trying}>
          {voices.length === 0 ? (
            <p className={s.row}>
              No voice matches.{" "}
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  show(EVERY);
                  // The button goes away with its message.
                  firstFilter.current?.focus();
                }}
              >
                Clear filters
              </button>
            </p>
          ) : (
            <ul className={v.voices}>
              {voices.map((x) => (
                <li
                  key={x.id}
                  aria-current={settings.voice === x.id ? "true" : undefined}
                >
                  <label className={v.choice}>
                    <input
                      type="radio"
                      name="voice"
                      checked={settings.voice === x.id}
                      onChange={() =>
                        saveVoiceSettings({ voice: x.id, narrator: "natural" })
                      }
                    />
                    <span>
                      <strong>
                        {x.id}
                        {sample?.at === x.id && sample.phase === "playing" && (
                          <span className={v.mark} aria-hidden="true" />
                        )}
                      </strong>
                      <span className={s.muted}>
                        {x.gender === "female" ? "Female" : "Male"},{" "}
                        {x.accentLabel}. {x.description}
                      </span>
                    </span>
                  </label>
                  <TryButton
                    action="Try"
                    of={x.id}
                    on={on(x.id)}
                    inRow
                    onTry={() => tryVoice(x.id, x.id)}
                    onStop={stop}
                  />
                </li>
              ))}
            </ul>
          )}
          <div className={v.filters}>
            <label className={s.field}>
              Style
              <select
                value={settings.style}
                onChange={(e) =>
                  saveVoiceSettings({ style: e.target.value as StyleId })
                }
              >
                {styles.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.field}>
              Speed: {speedWord}
              <select
                value={settings.speed}
                onChange={(e) =>
                  saveVoiceSettings({ speed: Number(e.target.value) })
                }
              >
                {SPEEDS.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp === 1 ? "Normal" : `${sp} times`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className={s.row}>
            <TryButton
              action="Try my choice"
              of={settings.voice}
              on={on("choice")}
              onTry={() => tryVoice("choice", settings.voice)}
              onStop={stop}
            />
          </p>
          <div className={v.now} data-on={natural !== null || undefined}>
            <Sentence
              sample={natural}
              before="Every voice reads the same sentence:"
              text={NATURAL.sample}
              written="en"
            />
            <RequestStatus state={natural?.status ?? IDLE} />
          </div>
        </div>
      </section>

      <section className={s.section} aria-labelledby="sound-h">
        <h2 id="sound-h" className={s.h2}>
          How diagrams sound
        </h2>
        <p className={s.muted}>
          The same controls as Sound and feel in every diagram. Try my sound
          plays a short reference curve without changing any graph.
        </p>
        {engine && (
          <SoundFeel
            engine={engine}
            style={style}
            onStyle={(x) => {
              saveFeel({ style: x });
              engine.setStyle(x);
            }}
            haptics={haptics}
            onHaptics={(on) => {
              saveFeel({ haptics: on });
              engine.setHaptics(on);
            }}
            voice={settings.selfVoicing}
            onVoice={(on) => saveVoiceSettings({ selfVoicing: on })}
            profile={profile}
            onProfile={(p) => saveSoundProfile(p)}
          />
        )}
      </section>
    </main>
  );
}
