"use client";

import { useState, useSyncExternalStore } from "react";
import { SPEECH_LANGUAGES, type SpeechLanguage } from "@unseen/engine";
import { useInputs } from "@/components/lab/useInputs";
import {
  chooseLanguage,
  saveVoiceSettings,
  useVoiceSettings,
} from "@/components/settings/voice";
import { type } from "@/components/speak/session";
import { lights, useLights } from "@/components/stage/lights";
import { stage } from "@/components/stage/store";
import { Icon } from "@/components/ui/Icon";
import { saveMotion, useMotionChoice } from "@/components/ui/motion";
import { saveShortcuts, useShortcutsOn } from "@/components/ui/shortcuts";
import { Switch } from "@/components/ui/Switch";
import { useMedia } from "@/components/ui/useMedia";
import { KeyboardHelp } from "./KeyboardHelp";
import a from "./access.module.css";

const onFilm = () => stage.get().film !== null;
const soundOn = () => stage.get().soundOn;
const no = () => false;

/**
 * Settings: everything that changes how Unseen reaches you (PLAN 5b), each choice in words and kept on
 * this device: from the header on a wide screen, inside the Menu on a smaller one. Only what this
 * device and this page can use is shown: keys with a keyboard, the film's sound on the film.
 */
export function AccessPanel({ leave }: { leave: () => void }) {
  const voice = useVoiceSettings();
  const light = useLights();
  const motion = useMotionChoice();
  const deviceStill = useMedia("(prefers-reduced-motion: reduce)");
  const letters = useShortcutsOn();
  const inputs = useInputs();
  const film = useSyncExternalStore(stage.subscribe, onFilm, no);
  const filmSound = useSyncExternalStore(stage.subscribe, soundOn, no);
  const [help, setHelp] = useState(false);
  const language = SPEECH_LANGUAGES.find((l) => l.id === voice.speechLanguage)!;

  return (
    <div className={a.panel}>
      <div className={a.group}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            leave();
            type();
          }}
        >
          <Icon name="bubble" />
          Ask by typing
        </button>
        <label className={a.field}>
          Spoken language
          <select
            value={voice.speechLanguage}
            onChange={(e) => chooseLanguage(e.target.value as SpeechLanguage)}
          >
            {SPEECH_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.id === "en" ? l.name : `${l.name} (${l.native})`}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={a.group}>
        <Switch
          label="Speak aloud"
          icon="sound"
          on={voice.selfVoicing}
          onChange={(on) => saveVoiceSettings({ selfVoicing: on })}
        />
        <p className={a.note}>
          {voice.selfVoicing
            ? `Unseen reads pages and replies aloud in ${language.name}.`
            : "Unseen stays quiet. Your screen reader reads the page."}
        </p>
        {film && (
          <Switch
            label="Film sound"
            icon="play"
            on={filmSound}
            onChange={(on) => stage.set({ soundOn: on })}
          />
        )}
      </div>
      <div className={a.group}>
        <Switch
          label="Dark mode"
          icon="moon"
          on={!light}
          onChange={(dark) => lights.save(!dark)}
        />
        <Switch
          label="Motion"
          icon="motion"
          on={motion && !deviceStill}
          onChange={saveMotion}
          why={
            deviceStill
              ? "Off, because this device asks for less motion."
              : undefined
          }
        />
      </div>
      {inputs.keys && (
        <div className={a.group}>
          <Switch
            label="Single-key shortcuts"
            icon="keys"
            on={letters}
            onChange={saveShortcuts}
          />
          <button
            type="button"
            className="btn-link"
            onClick={() => setHelp(true)}
          >
            Keyboard help
          </button>
          <KeyboardHelp open={help} onClose={() => setHelp(false)} />
        </div>
      )}
    </div>
  );
}
