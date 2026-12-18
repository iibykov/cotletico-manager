import { useEffect, useState, useRef, type RefObject } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { StadiumAudio } from "../sound";
import type { Match } from "../model";

export type AudioHandle = RefObject<StadiumAudio | null>;

export function StadiumSound({
  audio,
  events,
}: {
  audio: AudioHandle;
  events: Match["events"];
}) {
  const before = useRef(events.length);
  useEffect(() => {
    if (audio.current && events.length > before.current)
      audio.current.react(events.slice(before.current).map((e) => e.kind));
    before.current = events.length;
  }, [audio, events]);

  const [sound, setSound] = useState(false);
  const [volume, setVolume] = useState(48);
  useEffect(() => () => audio.current?.close(), [audio]);
  const switchSound = () => {
    if (audio.current) {
      audio.current.close();
      audio.current = null;
      setSound(false);
    } else {
      audio.current = new StadiumAudio();
      audio.current.volume(volume);
      audio.current.whistle(0);
      setSound(true);
    }
  };

  return (
    <div className="stadiumsound">
      <button
        className="link"
        onClick={switchSound}
        aria-label="Звук стадиона"
        aria-pressed={sound}
      >
        {sound ? <Volume2 /> : <VolumeX />}Трибуны
      </button>
      {sound && (
        <input
          aria-label="Громкость"
          type="range"
          min="0"
          max="100"
          value={volume}
          onChange={(ev) => {
            setVolume(+ev.target.value);
            audio.current?.volume(+ev.target.value);
          }}
        />
      )}
    </div>
  );
}

export function finalWhistle(
  audio: AudioHandle,
  report: Match,
  previous: number,
) {
  if (audio.current) {
    const finalAudio = audio.current;
    audio.current = null;
    finalAudio.react(report.events.slice(previous).map((e) => e.kind));
    window.setTimeout(() => finalAudio.close(), 1300);
  }
}
