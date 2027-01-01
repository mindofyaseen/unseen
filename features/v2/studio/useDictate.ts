import { useEffect, useRef, useState } from "react";
import { ENDING_TEXT, listen, useCanListen, type Listening } from "@/components/speak/recognition";

/**
 * Say one order into a text box. The words show as they are heard and the best guess stays when
 * the student stops. `say` tells the student what the microphone is doing.
 */
export function useDictate(say: (text: string) => void, setWords: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const canListen = useCanListen();
  const mic = useRef<Listening | null>(null);
  useEffect(() => () => mic.current?.cancel(), []);

  const dictate = () => {
    if (listening) return mic.current?.stop();
    mic.current = listen({
      language: "en",
      onLive: () => {
        setListening(true);
        say("Listening. Say one order.");
      },
      onWords: (heard) => setWords(heard),
      onEnd: (end) => {
        setListening(false);
        mic.current = null;
        if (end.kind === "heard") setWords(end.guesses[0] ?? "");
        else if (end.kind !== "stopped") say(ENDING_TEXT[end.kind]);
      },
    });
    if (!mic.current) say("This browser cannot listen. Type the order instead.");
  };

  return { listening, canListen, dictate };
}
