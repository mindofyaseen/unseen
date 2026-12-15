"use client";

import { useMemo, useRef, useState } from "react";
import { AudioRenderer, LANGUAGES, SPEECH_LANGUAGES, SPEEDS, speechFor, speechVoice, describeSoundProfile, sonifyFor, stylesFor, sweepSeconds, type Gender, type SoundProfile } from "@unseen/engine";
import { useSoundProfile } from "../../_preview/soundProfile";
import { playUrl, useVoiceSettings } from "../../_preview/voiceSettings";

/**
 * Voice settings (ADR-021). Choose the narrator for tours, tutor answers and the story:
 * a natural Amazon Polly voice (by language, gender, accent and age) and a speaking style,
 * or the student's own screen reader. Also the personal sound profile for diagrams (ADR-033).
 * Saved in this browser only.
 */
export default function VoiceClient() {
  const [settings, set] = useVoiceSettings();
  const [gender, setGender] = useState<Gender | "all">("all");
  const [accent, setAccent] = useState("all");
  const [status, setStatus] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sound, setSound] = useSoundProfile();

  function tryLanguage() {
    const out = speechFor("Vertex at 2, minus 1", settings.speechLanguage);
    const name = SPEECH_LANGUAGES.find((l) => l.id === settings.speechLanguage)!.name;
    const missing = settings.speechLanguage !== "en" && !speechVoice(settings.speechLanguage);
    setStatus(missing ? `${out.text} (This device has no ${name} voice, so the browser voice reads English. Screen readers get the ${name} text.)` : out.text);
    if (typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(out.spokenText);
    u.lang = out.lang;
    if (out.voice) u.voice = out.voice;
    speechSynthesis.speak(u);
  }
  const toneRef = useRef<AudioRenderer | null>(null);

  // Play the profile: the bottom to the top of a graph in the middle, then left to right.
  async function trySound(p: SoundProfile) {
    const audio = (toneRef.current ??= new AudioRenderer({ style: "precise" }));
    const c = sonifyFor(p);
    setStatus(describeSoundProfile(p));
    await audio.sweep(c.lowHz, c.highHz, 0, 0, sweepSeconds(1.2, p));
    await audio.sweep(Math.sqrt(c.lowHz * c.highHz), Math.sqrt(c.lowHz * c.highHz), -c.panWidth, c.panWidth, sweepSeconds(1.2, p));
  }

  const language = LANGUAGES.find((l) => l.code === settings.language) ?? LANGUAGES[0]!;
  const accents = useMemo(() => [...new Map(language.voices.map((v) => [v.accent, v.accentLabel])).entries()], [language]);
  const voices = language.voices.filter((v) => (gender === "all" || v.gender === gender) && (accent === "all" || v.accent === accent));
  const styles = stylesFor(settings.voice);

  async function tryVoice(voice: string, style = settings.style) {
    setStatus(`Playing ${voice}.`);
    audioRef.current?.pause();
    const res = await fetch("/api/voices/sample", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ voice, style, speed: settings.speed }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { audioUrl?: string | null; text?: string } | null;
    if (body?.audioUrl) {
      audioRef.current ??= new Audio();
      const ok = await playUrl(body.audioUrl, audioRef.current);
      setStatus(ok ? "" : "The sample could not play. Check your sound.");
      return;
    }
    setStatus("Natural voices are busy right now. Your browser's voice is used instead.");
    if (typeof speechSynthesis !== "undefined") speechSynthesis.speak(new SpeechSynthesisUtterance(body?.text ?? language.sample));
  }

  return (
    <main id="main">
      <h1>Voice</h1>
      <p>Choose who reads tours, tutor answers and the story to you. Your choice is saved in this browser only.</p>

      <fieldset>
        <legend>Spoken language</legend>
        {SPEECH_LANGUAGES.map((l, i) => (
          <span key={l.id}>
            {i > 0 && <br />}
            <label>
              <input
                type="radio"
                name="speechLanguage"
                checked={settings.speechLanguage === l.id}
                onChange={() => set(l.id === "ur" ? { speechLanguage: "ur", narrator: "system" } : { speechLanguage: l.id })}
              />{" "}
              {l.name}
              {l.id !== "en" && (
                <>
                  {" "}
                  (<span lang={l.bcp47}>{l.native}</span>)
                </>
              )}
            </label>
          </span>
        ))}
        <p className="pv-caption">
          Positions, key points, modes and voice replies are read in the chosen language; titles and labels stay as written. It uses your screen reader or this
          device&apos;s voice for that language (Edge and Android phones have most of them). Urdu also makes the narrator your own voice, because Amazon Polly has
          no Urdu voice. You can also say speak Hindi, speak Arabic, speak Spanish, speak French, speak Urdu or speak English. With Urdu chosen, voice commands work in Urdu too, for example <span lang="ur">اگلا نقطہ</span> or agla nukta.
        </p>
        <button type="button" onClick={tryLanguage}>
          Try the language
        </button>
      </fieldset>

      <fieldset>
        <legend>Narrator</legend>
        <label>
          <input type="radio" name="narrator" checked={settings.narrator === "natural"} onChange={() => set({ narrator: "natural" })} /> A natural voice (Amazon Polly)
        </label>
        <br />
        <label>
          <input type="radio" name="narrator" checked={settings.narrator === "system"} onChange={() => set({ narrator: "system" })} /> My own screen reader or browser voice
        </label>
      </fieldset>

      <fieldset>
        <legend>Self-voicing</legend>
        <label>
          <input type="checkbox" checked={settings.selfVoicing} onChange={(e) => set({ selfVoicing: e.target.checked })} /> Read each page and every voice command reply aloud
        </label>
        <p className="pv-caption">
          For listening without a screen reader. Leave it off if you use NVDA, JAWS, VoiceOver or TalkBack, so you do not hear things twice. Press V on any page, or the Speak a command button, to control Unseen by voice; say help to hear what you can say.
        </p>
      </fieldset>


      <fieldset>
        <legend>How diagrams sound</legend>
        <p className="pv-caption">Your sound profile changes pitch, stereo and speed for every diagram. You can also say: lower the pitch, higher the pitch, wider range, mono, stereo, play curves slower or reset the sound.</p>
        {(
          [
            ["pitch", "Pitch", [["low", "Low"], ["normal", "Normal"], ["high", "High"]]],
            ["range", "Pitch range", [["narrow", "Narrow (one octave)"], ["normal", "Normal (two octaves)"], ["wide", "Wide (three octaves)"]]],
            ["stereo", "Left and right", [["full", "Full stereo"], ["gentle", "Gentle stereo"], ["mono", "Mono (one ear)"]]],
            ["sweep", "Curve speed", [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]]],
          ] as const
        ).map(([key, label, options]) => (
          <p key={key}>
            <label>
              {label}{" "}
              <select value={sound[key]} onChange={(e) => setSound({ [key]: e.target.value } as Partial<SoundProfile>)}>
                {options.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          </p>
        ))}
        <button type="button" className="pv-btn" onClick={() => void trySound(sound)}>
          Try my sound
        </button>
      </fieldset>

      {settings.narrator === "natural" && (
        <>
          <p>
            <label>
              Language{" "}
              <select value={language.code} onChange={(e) => set({ language: e.target.value })}>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>{" "}
            <span className="pv-caption">More languages, starting with Urdu, are planned.</span>
          </p>

          <fieldset>
            <legend>Find a voice</legend>
            <label>
              Voice{" "}
              <select value={gender} onChange={(e) => setGender(e.target.value as Gender | "all")}>
                <option value="all">Women and men</option>
                <option value="female">Women</option>
                <option value="male">Men</option>
              </select>
            </label>{" "}
            <label>
              Accent{" "}
              <select value={accent} onChange={(e) => setAccent(e.target.value)}>
                <option value="all">All accents</option>
                {accents.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>

          <fieldset>
            <legend>
              Voices ({voices.length}). Selected: {settings.voice}
            </legend>
            <ul className="pv-voice-list">
              {voices.map((v) => (
                <li key={v.id}>
                  <label>
                    <input type="radio" name="voice" checked={settings.voice === v.id} onChange={() => set({ voice: v.id })} />{" "}
                    <strong>{v.id}</strong>, {v.gender === "female" ? "woman" : "man"}
                    {v.age === "young" ? " (child)" : ""}, {v.accentLabel}. {v.description}.
                  </label>{" "}
                  <button type="button" className="pv-btn" onClick={() => void tryVoice(v.id)} aria-label={`Try ${v.id}`}>
                    Try
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>

          <fieldset>
            <legend>Style for {settings.voice}</legend>
            {styles.map((s) => (
              <div key={s.id}>
                <label>
                  <input type="radio" name="style" checked={settings.style === s.id} onChange={() => set({ style: s.id })} /> <strong>{s.label}</strong>: {s.description}
                </label>
              </div>
            ))}
          </fieldset>

          <p>
            <label>
              Speed{" "}
              <select value={settings.speed} onChange={(e) => set({ speed: Number(e.target.value) })}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s === 1 ? "Normal" : s < 1 ? `Slower (${Math.round(s * 100)}%)` : `Faster (${Math.round(s * 100)}%)`}
                  </option>
                ))}
              </select>
            </label>{" "}
            <button type="button" className="pv-btn pv-btn-primary" onClick={() => void tryVoice(settings.voice)}>
              Try my choice
            </button>
          </p>
        </>
      )}
      <p className="pv-caption" role="status">
        {status}
      </p>
    </main>
  );
}
