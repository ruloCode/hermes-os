// Voz del sistema (Apple) para Bobul. Una petición JSON por línea; responde PCM de 16 bits en base64.
// `apple --voces es-CO` lista las voces instaladas de ese acento, la mejor calidad primero.
import AVFoundation

let args = CommandLine.arguments
if args.count == 3, args[1] == "--voces" {
  let found = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == args[2] }
  for v in found.sorted(by: { $0.quality.rawValue > $1.quality.rawValue }) { print("\(v.identifier)\t\(v.name)") }
  exit(0)
}
guard args.count == 3, let voice = AVSpeechSynthesisVoice(identifier: args[1]), let rate = Float(args[2]) else { exit(2) }
let synth = AVSpeechSynthesizer()

func speak(_ text: String) {
  let u = AVSpeechUtterance(string: text)
  u.voice = voice
  u.rate = rate
  var pcm = Data(), hz = 22050.0, done = false
  synth.write(u) { buffer in
    guard !done, let b = buffer as? AVAudioPCMBuffer else { return }
    hz = b.format.sampleRate
    if b.frameLength == 0 {
      done = true
      let out: [String: Any] = ["hz": Int(hz), "audio": pcm.base64EncodedString()]
      FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out) + Data([10]))
      return
    }
    for i in 0..<Int(b.frameLength) {
      var s: Int16 = 0
      if let f = b.floatChannelData { s = Int16(max(-1, min(1, f[0][i])) * 32767) } else if let n = b.int16ChannelData { s = n[0][i] }
      withUnsafeBytes(of: s.littleEndian) { pcm.append(contentsOf: $0) }
    }
  }
}

DispatchQueue.global().async {
  while let line = readLine() {
    guard let d = line.data(using: .utf8), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let t = j["texto"] as? String else { continue }
    DispatchQueue.main.async { speak(t) }
  }
  exit(0)
}
RunLoop.main.run()
