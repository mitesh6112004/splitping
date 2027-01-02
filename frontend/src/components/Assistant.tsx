import { useEffect, useRef, useState } from "react";
import { Mic, ScanLine, Sparkles, Square } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { api } from "../services/api";
import type { Group, Preview } from "../services/types";
import { toWav } from "../services/audio";
import { Busy, Failure, Modal } from "./UI";
import { ExpenseEditor } from "./ExpenseEditor";

type Mode = "text" | "voice" | "receipt";
const titles = {
  text: "Describe an expense",
  voice: "Voice expense",
  receipt: "Scan a receipt",
};

function Recording({ select }: { select: (file: File) => void }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<
    "idle" | "waiting" | "recording" | "encoding"
  >("idle");
  const [error, setError] = useState<unknown>();
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  async function start() {
    setState("waiting");
    setError(null);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const active = new MediaRecorder(stream);
      recorder.current = active;
      const parts: Blob[] = [];
      active.ondataavailable = (e) => parts.push(e.data);
      active.start();
      setState("recording");
      const timer = setTimeout(() => {
        if (active.state === "recording") active.stop();
      }, 60000);
      active.onstop = async () => {
        clearTimeout(timer);
        active.stream.getTracks().forEach((t) => t.stop());
        if (!mounted.current) return;
        setState("encoding");
        try {
          const wav = await toWav(new Blob(parts, { type: active.mimeType }));
          if (mounted.current) select(wav);
        } catch {
          setError(
            Error("Could not convert the recording. Upload a WAV or MP3 file."),
          );
        } finally {
          setState("idle");
        }
      };
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setState("idle");
      setError(
        Error(
          "Allow microphone access on localhost or HTTPS, or upload a recording.",
        ),
      );
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={state === "waiting" || state === "encoding"}
        onClick={() =>
          state === "recording" ? recorder.current?.stop() : start()
        }
      >
        {state === "recording" ? (
          <>
            <Square size={16} />
            Stop recording
          </>
        ) : state === "idle" ? (
          <>
            <Mic size={18} />
            Record up to 1 minute
          </>
        ) : (
          <Busy />
        )}
      </button>
      <Failure error={error} />
    </>
  );
}
export function Assistant({ group }: { group: Group }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const media = mode === "voice";
  const generate = useMutation({
    mutationFn: async () => {
      if (!mode) throw Error("Choose an input");
      const path = "/ai/" + group._id + "/" + mode;
      if (mode === "text")
        return (await api.post<Preview>(path, { text: text.trim() })).data;
      if (!file) throw Error("Choose a file first.");
      const type = file.type === "audio/x-wav" ? "audio/wav" : file.type;
      if (
        !(
          media ? ["audio/wav", "audio/mpeg"] : ["image/jpeg", "image/png"]
        ).includes(type)
      )
        throw Error("Unsupported file format.");
      if (!file.size || file.size > (media ? 8 : 5) * 1024 * 1024)
        throw Error("File is empty or too large.");
      return (
        await api.post<Preview>(path, file, {
          headers: { "Content-Type": type },
        })
      ).data;
    },
  });
  function open(next: Mode | null) {
    generate.reset();
    setText("");
    setFile(undefined);
    setMode(next);
  }
  return (
    <>
      <div className="tools row">
        <button
          className="icon"
          aria-label="Voice expense"
          title="Voice expense"
          onClick={() => open("voice")}
        >
          <Mic />
        </button>
        <button
          className="icon"
          aria-label="Scan receipt"
          title="Scan receipt"
          onClick={() => open("receipt")}
        >
          <ScanLine />
        </button>
        <button
          className="icon ai"
          aria-label="AI expense"
          title="AI expense"
          onClick={() => open("text")}
        >
          <Sparkles />
          AI
        </button>
      </div>
      {mode &&
        (generate.data ? (
          <ExpenseEditor
            group={group}
            preview={generate.data}
            close={() => open(null)}
          />
        ) : (
          <Modal title={titles[mode]} close={() => open(null)}>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (!generate.isPending) generate.mutate();
              }}
            >
              {mode === "text" ? (
                <label>
                  What happened?
                  <textarea
                    autoFocus
                    value={text}
                    maxLength={4000}
                    rows={4}
                    required
                    placeholder="I paid ₹1,500 for dinner today. Split equally among everyone."
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
              ) : (
                <>
                  {media && (
                    <>
                      <p>Speak in Hindi, English or Hinglish.</p>
                      <Recording select={setFile} />
                    </>
                  )}
                  <label>
                    {media
                      ? "WAV or MP3 · up to 8 MB"
                      : "JPEG or PNG · up to 5 MB"}
                    <input
                      type="file"
                      accept={media ? ".wav,.mp3" : "image/jpeg,image/png"}
                      onChange={(e) => setFile(e.target.files?.[0])}
                    />
                  </label>
                  {file && (
                    <p className="text-sm break-all">Selected: {file.name}</p>
                  )}
                </>
              )}
              <p className="muted text-sm">
                Gemini will process your input. Remove sensitive details first.
                You’ll review the draft before saving.
              </p>
              <Failure error={generate.error} />
              <button
                className="primary"
                disabled={
                  generate.isPending || (mode === "text" ? !text.trim() : !file)
                }
              >
                {generate.isPending ? <Busy /> : "Preview expense"}
              </button>
            </form>
          </Modal>
        ))}
    </>
  );
}
