// Browsers generally record WebM or MP4. The API accepts mono PCM WAV.
export async function toWav(blob: Blob) {
  const audio = new AudioContext({ sampleRate: 16000 });
  try {
    const buffer = await audio.decodeAudioData(await blob.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const bytes = new ArrayBuffer(44 + samples.length * 2);
    const data = new DataView(bytes);
    function label(offset: number, value: string) {
      for (let i = 0; i < value.length; i++)
        data.setUint8(offset + i, value.charCodeAt(i));
    }
    label(0, "RIFF");
    data.setUint32(4, bytes.byteLength - 8, true);
    label(8, "WAVEfmt ");
    data.setUint32(16, 16, true);
    data.setUint16(20, 1, true);
    data.setUint16(22, 1, true);
    data.setUint32(24, buffer.sampleRate, true);
    data.setUint32(28, buffer.sampleRate * 2, true);
    data.setUint16(32, 2, true);
    data.setUint16(34, 16, true);
    label(36, "data");
    data.setUint32(40, samples.length * 2, true);
    samples.forEach((value, i) =>
      data.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, value)) * 32767, true),
    );
    return new File([bytes], "expense.wav", { type: "audio/wav" });
  } finally {
    await audio.close();
  }
}
